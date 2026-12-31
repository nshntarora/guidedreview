import { randomUUID } from "node:crypto";
import { writeFile } from "node:fs/promises";
import { emitKeypressEvents, type Key } from "node:readline";
import {
  PROVIDER_LIST,
  annotateReview,
  formatAgentPrompt,
  formatNotesMarkdown,
  getProviderClient,
  type ReviewTokenUsage,
} from "@guided-review/core";
import { applyDetectedAgent, type ResolvedCliSettings } from "../config";
import { createDefaultAgentIo, detectAll } from "../codingAgents";
import { rebuildLocalReview, type LocalReviewSnapshot } from "../git/localDiff";
import { SessionStore } from "../review/sessionStore";
import { formatLineRangeLabel } from "@guided-review/ui/review/commentTypes";
import { colors } from "./theme";
import { copyPrompt } from "./clipboard";
import { loadReview } from "./session";
import {
  paint,
  reviewRows,
  sameSide,
  selectedAnchor,
  sidebarCell,
  sidebarLabel,
  sidebarWidth,
  type Row,
} from "./view";

interface Choice extends Row {
  action?: () => void | Promise<void>;
}
interface Prompt {
  label: string;
  value: string;
  submit: (value: string) => void | Promise<void>;
  secret?: boolean;
}
const help = [
  "Tab          Switch between sidebar and diff",
  "Shift+↑↓     Extend a line selection",
  "j/k or ↑↓    Move one line",
  "PgUp/PgDn    Move one page",
  "g / G        First / last line",
  "h/l or ←→    Previous / next file or unit",
  "[ / ]        Pan long lines",
  "Enter / c    Comment on code or edit a note",
  "/            Search this view · n/N next/previous",
  "s            Choose scope or commit",
  "r            Refresh from Git",
  "f / u        Files / AI review units",
  "a            Structure with AI · Esc cancels",
  "p            Agent, model, key or connection test",
  "v            Start a range, move, then Enter to comment",
  "d / Del      Delete a note on the selected line",
  "m            Browse notes",
  "e            Copy agent prompt to clipboard",
  "x            Save Markdown notes",
  "Esc          Back",
  "q / Ctrl+C   Quit",
];

export async function runTerminal(local: LocalReviewSnapshot, initial: ResolvedCliSettings) {
  const { stdin: input, stdout: out } = process;
  const store = new SessionStore(local.repo.gitDir);
  let review = await loadReview(local, store);
  let { settings, codingAgent } = initial;
  let cursor = 0,
    pan = 0,
    search = "",
    status = "",
    progress = "",
    busy = false,
    closed = false,
    pasting = false;
  let menu: { title: string; items: Choice[]; index: number } | undefined;
  let prompt: Prompt | undefined;
  let abort: AbortController | undefined;
  let rows: Row[] = [];
  let inSidebar = false;
  let counts: number[] = [];
  function updateCounts() {
    const byPath = new Map<string, number>();
    for (const note of review.notes)
      byPath.set(note.filePath, (byPath.get(note.filePath) ?? 0) + 1);
    counts = review.units.map((unit) =>
      review.grouped
        ? review.notes.filter((note) =>
            unit.files.some(
              (ref) =>
                ref.fileId === note.filePath &&
                (note.scope === "file" ||
                  !ref.hunkIds.length ||
                  ref.hunkIds.some((id) => note.lineIds.at(-1)?.startsWith(id + ":"))),
            ),
          ).length
        : (byPath.get(unit.title) ?? 0),
    );
  }
  const width = () => Math.max(1, out.columns - 1);
  const height = () => Math.max(1, out.rows - 4);
  function rebuild() {
    rows = reviewRows(
      review.units[review.index],
      review.snapshot.diff,
      review.notes,
      Math.max(1, width() - sidebarWidth(width()) - 2),
    );
    cursor = Math.min(cursor, rows.length - 1);
  }
  function jump(index: number) {
    review.index = Math.max(0, Math.min(index, review.units.length - 1));
    cursor = pan = scroll = 0;
    rangeStart = undefined;
    menu = undefined;
    rebuild();
  }
  let previous: string[] = [];
  let scroll = 0;
  let rangeStart: number | undefined;
  function draw() {
    if (closed) return;
    const w = width(),
      h = height(),
      { snapshot, units, index, notes, tree } = review;
    if (w < 23 || out.rows < 6) {
      out.write("\x1b[2J\x1b[H" + "Resize or Ctrl+C".slice(0, w));
      previous = [];
      return;
    }
    const side = menu ? 0 : sidebarWidth(w);
    const activeRow = review.grouped ? index : tree.positions[index];
    const sideLength = review.grouped ? units.length : tree.entries.length;
    const sideTop = Math.max(0, Math.min(activeRow - Math.floor(h / 2), sideLength - h));
    const scope = snapshot.scopes.find((s) => s.id === snapshot.selectedScope);
    const list = menu?.items ?? rows,
      pos = menu?.index ?? cursor;
    if (!menu) scroll = Math.max(0, Math.min(scroll, pos, list.length - h), pos - h + 1);
    const top = menu ? Math.max(0, Math.min(pos - Math.floor(h / 2), list.length - h)) : scroll;
    const lines = [
      paint("//!? ", 5, colors.primary, colors.raised) +
        paint(
          w < 56
            ? `${scope?.label ?? snapshot.selectedScope}`
            : `Guided Review  ${scope?.label ?? snapshot.selectedScope}  ${snapshot.context.headRef}  +${scope?.stat.additions ?? 0} -${scope?.stat.deletions ?? 0}  ·  ${notes.length} ${notes.length === 1 ? "note" : "notes"}`,
          w - 5,
          colors.text,
          colors.raised,
        ),
      sidebarCell(
        review.grouped ? " f Files  [u Units]" : "[f Files]  u Units",
        side,
        true,
        inSidebar,
      ) +
        paint(
          menu?.title ??
            `${review.grouped ? "Unit" : "File"} ${index + 1}/${units.length}  ${units[index].title}`,
          w - side,
          colors.primary,
          colors.panel,
        ),
    ];
    for (let i = top; i < top + h; i++) {
      const item = list[i];
      const nav = sideTop + i - top;
      const entry = review.grouped ? undefined : tree.entries[nav];
      const active = nav === activeRow;
      const unitIndex = review.grouped ? nav : entry?.index;
      let left = "";
      const indent = entry?.prefix.slice(0, Math.max(0, side - 12)) ?? "";
      if (entry?.directory) left = indent + entry.directory;
      else if (side && unitIndex !== undefined && units[unitIndex])
        left = sidebarLabel(
          units[unitIndex],
          review.grouped,
          side,
          active,
          counts[unitIndex],
          indent,
        );
      const current = i === pos && (!!menu || !inSidebar);
      const inRange =
        !menu &&
        rangeStart !== undefined &&
        !!item &&
        sameSide(rows[rangeStart], item) &&
        i >= Math.min(rangeStart, pos) &&
        i <= Math.max(rangeStart, pos);
      const background = current || inRange ? colors.selection : colors.background;
      lines.push(
        sidebarCell(left, side, active, inSidebar, indent.length + (entry?.directory ? 2 : 0)) +
          (item
            ? paint(current ? "› " : inRange ? "│ " : "  ", 2, colors.primary, background) +
              paint(item.text, w - side - 2, item.color, background, menu ? 0 : pan, item.tokens)
            : paint("", w - side)),
      );
    }
    function hint() {
      const confirm = "Enter confirm · Esc cancel · Ctrl+U clear";
      if (prompt && rangeStart === undefined) return confirm;
      if (menu) return pos + 1 + "/" + list.length;
      if (inSidebar) return "↑↓ browse · Enter review · f files · u units";
      if (rangeStart !== undefined) {
        const first = rows[rangeStart],
          last = rows[cursor];
        if (!sameSide(first, last)) return "Select lines on the same side of one file · Esc cancel";
        const a = first.anchor!.startLine,
          b = last.anchor!.startLine;
        const range =
          a === 1 && b === 1
            ? "Whole file"
            : a === b
              ? "L" + a
              : `L${Math.min(a, b)}–L${Math.max(a, b)}`;
        return range + " · " + (prompt ? confirm : "Enter comment · Esc cancel");
      }
      if (pan) return "Column " + (pan + 1) + " · Esc reset";
      if (review.stale) return "Diff changed. Saving replaces the previous session.";
      return `${pos + 1}/${list.length}  ${codingAgent ?? settings.provider} · ${settings.model} ${settings.apiKey ? "" : "· p connect"}`;
    }
    const info = progress || status || hint();
    lines.push(paint(info, w, colors.muted, colors.panel));
    if (prompt) {
      const value = prompt.secret ? "•".repeat(prompt.value.length) : prompt.value;
      lines.push(
        paint(
          prompt.label + " " + value.slice(-Math.max(1, w - prompt.label.length - 3)) + "▏",
          w,
          colors.text,
          colors.raised,
        ),
      );
    } else
      lines.push(
        paint(
          menu
            ? w < 42
              ? "↵ select  Esc back"
              : "↑↓ move   Enter select   Esc back   q quit"
            : inSidebar
              ? "Tab diff   a structure   m notes   e copy prompt   ? help   q quit"
              : rows[cursor].note
                ? "↵ edit  d delete  m notes  ? help  q quit"
                : w < 72
                  ? "↵ comment  d delete  v range  m notes  ? help  q quit"
                  : "↵/c comment  d delete  v range  Tab panel  m notes  e copy prompt  a AI  ? help  q quit",
          w,
          colors.text,
          colors.raised,
        ),
      );
    // Avoid retransmitting unchanged diff lines on remote terminals.
    const frame = lines.slice(0, out.rows);
    const update = frame
      .map((line, i) => (line === previous[i] ? "" : `\x1b[${i + 1};1H\x1b[2K${line}`))
      .join("");
    if (update) out.write(update);
    previous = frame;
  }
  function choose(title: string, items: Choice[], index = 0) {
    menu = { title, items, index };
  }
  async function refresh(scope = review.snapshot.selectedScope) {
    const next = await rebuildLocalReview(review.snapshot.repo, scope);
    if (next.empty) throw new Error("No changes in that scope. Press s to choose another.");
    review = await loadReview(next, store);
    updateCounts();
    jump(review.index);
  }
  function configure() {
    choose("Settings · this session only", [
      {
        text: "Choose a local coding agent",
        action: async () => {
          const agents = await detectAll(createDefaultAgentIo());
          if (!agents.length)
            throw new Error("No agents detected. Set a provider key or install a supported agent.");
          choose(
            "Coding agents",
            agents.map((agent) => ({
              text:
                agent.displayName +
                "  " +
                (agent.auth.usableForReview
                  ? (agent.auth.model ?? agent.provider)
                  : (agent.auth.reason ?? "Unavailable")),
              action: () => {
                const applied = applyDetectedAgent(
                  agent,
                  agent.id === codingAgent ? settings.model : undefined,
                );
                settings = applied.settings;
                codingAgent = agent.id;
              },
            })),
          );
        },
      },
      {
        text: "Switch provider and enter a new key",
        action: () =>
          choose(
            "Provider",
            PROVIDER_LIST.map((provider) => ({
              text: provider.displayName,
              action: () => {
                prompt = {
                  label: "API key",
                  value: "",
                  secret: true,
                  submit: (apiKey) => {
                    if (apiKey) {
                      settings = { provider: provider.id, model: provider.defaultModelId, apiKey };
                      codingAgent = null;
                    }
                  },
                };
              },
            })),
          ),
      },
      {
        text: "Model  " + settings.model,
        action: () => {
          prompt = {
            label: "Model",
            value: settings.model,
            submit: (model) => {
              if (model) settings = { ...settings, model };
            },
          };
        },
      },
      {
        text: "Use API key for " + settings.provider,
        action: () => {
          prompt = {
            label: "API key",
            value: "",
            secret: true,
            submit: (apiKey) => {
              if (apiKey) {
                settings = {
                  provider: settings.provider,
                  model: settings.model,
                  baseUrl: settings.baseUrl,
                  apiKey,
                };
                codingAgent = null;
              }
            },
          };
        },
      },
      {
        text: "Endpoint  " + (settings.baseUrl ?? "provider default"),
        action: () => {
          if (codingAgent) throw new Error("Use your own key to change the endpoint.");
          prompt = {
            label: "Base URL",
            value: settings.baseUrl ?? "",
            submit: (baseUrl) => {
              if (baseUrl && !["http:", "https:"].includes(new URL(baseUrl).protocol))
                throw new Error("Enter an HTTP or HTTPS URL.");
              settings = { ...settings, baseUrl: baseUrl || undefined };
            },
          };
        },
      },
      {
        text: "Test connection",
        action: async () => {
          await getProviderClient(settings.provider).testConnection(settings);
          status = "Connected";
        },
      },
    ]);
  }
  async function structure() {
    if (!settings.apiKey) {
      configure();
      status = "Choose an agent or enter a key first.";
      return;
    }
    progress = "Structuring review · Esc cancel";
    const controller = new AbortController();
    abort = controller;
    let usage: ReviewTokenUsage | undefined;
    try {
      for await (const event of annotateReview({
        diff: review.snapshot.diff,
        context: review.snapshot.context,
        settings,
        signal: controller.signal,
      })) {
        if (controller.signal.aborted) return;
        if (event.type === "ERROR") throw new Error(event.error.message);
        if (event.type === "STATUS")
          progress =
            (event.phase === "waiting_for_tokens" ? "Waiting for provider" : "Receiving plan") +
            " · Esc cancel";
        if (event.type === "UNIT") progress = "Planning · " + event.unit.title;
        if (event.type === "USAGE") usage = event.usage;
        if (event.type === "DONE") {
          if (!event.plan.units.length) throw new Error("Empty plan. Press a to retry.");
          review.plan = event.plan;
          review.grouped = true;
          review.usage = usage;
          updateCounts();
          jump(0);
          await review.save();
        }
        draw();
      }
    } finally {
      abort = undefined;
    }
  }
  function find(direction: number) {
    if (!search) return;
    for (let i = 1; i <= rows.length; i++) {
      const next = (cursor + i * direction + rows.length) % rows.length;
      if (rows[next].text.toLowerCase().includes(search)) {
        cursor = next;
        return;
      }
    }
    status = "No matches in this view.";
  }
  function handle(str: string, key: Key): void | Promise<void> {
    const name = key.name;
    status = "";
    if (prompt) {
      if (name === "escape") prompt = undefined;
      else if (name === "return") {
        const entry = prompt;
        prompt = undefined;
        return entry.submit(entry.value.trim());
      } else if (name === "backspace")
        prompt.value = Array.from(prompt.value).slice(0, -1).join("");
      else if (key.ctrl && name === "u") prompt.value = "";
      else if (str && !key.ctrl && !key.meta && !/\p{Cc}/u.test(str)) prompt.value += str;
      return;
    }
    if (name === "escape") {
      if (!menu) inSidebar = false;
      menu = undefined;
      pan = 0;
      rangeStart = undefined;
      return;
    }
    if (str === "q") {
      finish();
      return;
    }
    const { anchor, note } = rows[cursor];
    const comment = !inSidebar && (str === "c" || (name === "return" && (anchor || note)));
    if (review.stale && !menu && (str === "a" || comment)) {
      choose("Replace saved review for the older diff?", [
        { text: "Cancel" },
        {
          text: "Start fresh",
          action: () => {
            review.stale = false;
            return handle(str, key);
          },
        },
      ]);
      return;
    }
    const pos = menu?.index ?? (inSidebar ? review.index : cursor);
    const max = (menu?.items ?? (inSidebar ? review.units : rows)).length - 1;
    const move =
      name === "up" || str === "k"
        ? -1
        : name === "down" || str === "j"
          ? 1
          : name === "pageup"
            ? -height()
            : name === "pagedown" || str === " "
              ? height()
              : str === "g" || name === "home"
                ? -max
                : str === "G" || name === "end"
                  ? max
                  : 0;
    if (move) {
      const next = Math.min(max, Math.max(0, pos + move));
      if (menu) menu.index = next;
      else if (inSidebar) {
        if (next !== pos) jump(next);
      } else if (key.shift && (name === "up" || name === "down")) {
        if (!anchor || anchor.scope) {
          status = "Start on a code line.";
          return;
        }
        rangeStart ??= cursor;
        for (let i = cursor + move; rows[i]; i += move) {
          if (
            rows[i].note ||
            (rows[i].anchor &&
              rows[i].anchor?.filePath === rows[rangeStart].anchor?.filePath &&
              !sameSide(rows[rangeStart], rows[i]))
          )
            continue;
          if (sameSide(rows[rangeStart], rows[i])) cursor = i;
          else status = "Select lines on the same side of one file.";
          break;
        }
      } else cursor = next;
      return;
    }
    if (menu) {
      if (name === "return") {
        const action = menu.items[pos]?.action;
        menu = undefined;
        return action?.();
      }
      return;
    }
    const { snapshot, units, index, notes } = review;
    if (name === "tab" && sidebarWidth(width())) {
      inSidebar = !inSidebar;
      rangeStart = undefined;
    } else if (inSidebar && name === "return") inSidebar = false;
    else if (inSidebar && ["v", "c", "d", "/", "n", "N", "[", "]"].includes(str)) {
      status = "Press Enter to focus the diff.";
    } else if (name === "left" || str === "h") jump(index - 1);
    else if (name === "right" || str === "l") jump(index + 1);
    else if (str === "[" || str === "]") pan = Math.max(0, pan + (str === "]" ? 12 : -12));
    else if (str === "?")
      choose(
        "Keyboard shortcuts",
        help.map((text) => ({ text })),
      );
    else if ((name === "return" && !comment) || name === "tab")
      choose(
        "Jump to",
        units.map((unit, i) => ({ text: unit.title, action: () => jump(i) })),
        index,
      );
    else if (str === "s")
      choose(
        "Compare",
        snapshot.scopes.map((s) => ({
          text: s.label + "  " + s.meta + "  " + s.description,
          action: () => refresh(s.id),
        })),
        snapshot.scopes.findIndex((s) => s.id === snapshot.selectedScope),
      );
    else if (str === "r") return refresh();
    else if (str === "p") configure();
    else if (str === "a") return structure();
    else if (str === "u" && !review.plan) status = "Press a to structure this diff first.";
    else if (str === "f" || str === "u") {
      review.grouped = str === "u";
      updateCounts();
      jump(0);
    } else if (str === "/")
      prompt = {
        label: "Find",
        value: "",
        submit: (value) => {
          search = value.toLowerCase();
          find(1);
        },
      };
    else if (str === "n" || str === "N") find(str === "n" ? 1 : -1);
    else if (str === "v") {
      if (rangeStart !== undefined) rangeStart = undefined;
      else if (anchor && !anchor.scope) rangeStart = cursor;
      else status = "Start on a code line.";
    } else if (comment) {
      let selected = selectedAnchor(rows, cursor, cursor);
      if (rangeStart !== undefined) {
        selected = selectedAnchor(rows, rangeStart, cursor);
        if (!selected) {
          status = "Select lines on the same side of one file.";
          return;
        }
      }
      if (!anchor && !note) {
        status = "Move to a code line or note first.";
        return;
      }
      prompt = {
        label: selected?.scope === "file" || note?.scope === "file" ? "Whole file" : "Comment",
        value: note?.body ?? "",
        submit: async (body) => {
          if (!body) return;
          rangeStart = undefined;
          if (note) note.body = body;
          else if (selected) notes.push({ ...selected, id: randomUUID(), body });
          updateCounts();
          rebuild();
          await review.save();
          status = "Comment saved · m notes · e copy prompt";
        },
      };
    } else if (!inSidebar && (str === "d" || name === "delete")) {
      const targets = note
        ? [note]
        : notes.filter((n) => {
            if (!anchor || n.filePath !== anchor.filePath) return false;
            if (n.scope === "file") return anchor.startLine === 1;
            return !anchor.scope && n.lineIds.includes(anchor.lineIds[0]);
          });
      if (!targets.length) {
        status = "No comment here. Press m to browse notes.";
        return;
      }
      choose("Delete which comment?", [
        { text: "Cancel" },
        ...targets.map((target) => ({
          text: "Delete · " + target.body,
          action: async () => {
            review.notes = notes.filter((n) => n !== target);
            rangeStart = undefined;
            updateCounts();
            rebuild();
            await review.save();
            status = "Comment deleted";
          },
        })),
      ]);
    } else if (str === "m" || str === "e" || str === "x") {
      if (!notes.length) {
        status = "No notes yet. Press c on a code line.";
        return;
      }
      if (str === "e")
        return copyPrompt(formatAgentPrompt(notes)).then((message) => {
          status = message;
        });
      if (str === "m")
        choose(
          "Notes",
          notes.map((n) => ({
            text: `${n.scope === "file" ? n.filePath : formatLineRangeLabel(n.filePath, n.startLine, n.endLine)}  ${n.body}`,
            action: () => {
              inSidebar = false;
              review.grouped = false;
              updateCounts();
              jump(review.files.units.findIndex((u) => u.title === n.filePath));
              cursor = Math.max(
                0,
                rows.findIndex((row) => row.note === n),
              );
            },
          })),
        );
      else {
        const exportPrompt: Prompt = {
          label: "Save as",
          value: "review.md",
          submit: async (path) => {
            try {
              await writeFile(path, formatNotesMarkdown(notes), { flag: "wx", mode: 0o600 });
            } catch (error) {
              prompt = exportPrompt;
              if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
              status = "File exists. Ctrl+U to enter a new path.";
              return;
            }
            status = "Saved " + path;
          },
        };
        prompt = exportPrompt;
      }
    }
  }
  let done: () => void;
  const stopped = new Promise<void>((resolve) => {
    done = resolve;
  });
  function finish() {
    closed = true;
    abort?.abort();
    done();
  }
  function resize() {
    previous = [];
    if (!sidebarWidth(width())) inSidebar = false;
    rangeStart = undefined;
    rebuild();
    draw();
  }
  function onKey(str: string, key: Key) {
    if (width() < 23 || out.rows < 6) {
      if (key.ctrl && key.name === "c") finish();
      return;
    }
    if (key.name === "paste-start") {
      pasting = true;
      return;
    }
    if (key.name === "paste-end") {
      pasting = false;
      draw();
      return;
    }
    if (pasting) {
      if (prompt && str && !/\p{Cc}/u.test(str)) prompt.value += str;
      return;
    }
    if (key.ctrl && key.name === "c") {
      finish();
      return;
    }
    if (busy) {
      if (str === "q" && abort) {
        finish();
        return;
      }
      if (key.name === "escape" && abort) {
        abort.abort();
        status = "Canceled";
      }
      return;
    }
    try {
      const pending = handle(str, key);
      if (!pending) {
        draw();
        return;
      }
      busy = true;
      progress ||= "Working…";
      draw();
      void pending
        .catch((error) => {
          status = String(error);
        })
        .finally(() => {
          busy = false;
          progress = "";
          draw();
        });
    } catch (error) {
      status = String(error);
      draw();
    }
  }
  updateCounts();
  rebuild();
  emitKeypressEvents(input);
  const raw = input.isRaw;
  try {
    input.setRawMode(true);
    input.on("keypress", onKey);
    out.on("resize", resize);
    process.on("SIGTERM", finish);
    process.on("SIGHUP", finish);
    process.on("SIGINT", finish);
    out.write("\x1b[?1049h\x1b[?25l\x1b[?2004h");
    draw();
    await stopped;
  } finally {
    input.off("keypress", onKey);
    input.setRawMode(raw);
    input.pause();
    out.off("resize", resize);
    process.off("SIGTERM", finish);
    process.off("SIGHUP", finish);
    process.off("SIGINT", finish);
    out.write("\x1b[?2004l\x1b[0m\x1b[?25h\x1b[?1049l");
  }
}
