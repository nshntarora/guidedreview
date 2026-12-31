import stringWidth from "string-width";
import { resolveUnitFiles, type ParsedDiff, type ReviewUnit } from "@guided-review/core";
import { lineIdFor, sideForLine, type DraftComment } from "@guided-review/ui/review/commentTypes";

import { highlight, syntaxTokens, type Token } from "./syntax";
import { colors } from "./theme";

export interface Row {
  tokens?: Token[];
  text: string;
  color?: string;
  anchor?: Pick<
    DraftComment,
    "scope" | "filePath" | "side" | "startLine" | "endLine" | "lineIds" | "selectedCode"
  >;
  note?: DraftComment;
}

// All repository, provider and user text passes through here before ANSI styling.
export function clean(text: string) {
  return text.replaceAll("\t", "    ").replace(/[\p{Cc}\u202a-\u202e\u2066-\u2069]/gu, " ");
}
const segments = new Intl.Segmenter(undefined, { granularity: "grapheme" });
export function clip(value: string, width: number, offset = 0) {
  return viewport(value, width, offset).text;
}

function viewport(value: string, width: number, offset: number) {
  const text = clean(value);
  if (/^[ -~]*$/.test(text)) return { text: text.slice(offset, offset + width), start: offset };
  let result = "",
    column = 0,
    start = 0;
  for (const { segment } of segments.segment(text)) {
    const size = stringWidth(segment);
    if (column + size > offset + width) break;
    if (column >= offset) result += segment;
    else start += segment.length;
    column += size;
  }
  return { text: result, start };
}

export function reviewRows(
  unit: ReviewUnit,
  diff: ParsedDiff,
  notes: DraftComment[],
  width: number,
) {
  const rows: Row[] = [];
  function prose(value: string, color: string) {
    for (const paragraph of value.split("\n")) {
      let line = "",
        used = 0;
      for (const { segment } of segments.segment(clean(paragraph))) {
        const size = stringWidth(segment);
        if (used + size > width) {
          rows.push({ text: line, color });
          line = "";
          used = 0;
        }
        line += segment;
        used += size;
      }
      rows.push({ text: line, color });
    }
  }
  function showNote(note: DraftComment) {
    const start = rows.length;
    const range =
      note.scope === "file"
        ? "Whole file"
        : note.startLine === note.endLine
          ? `L${note.startLine}`
          : `L${note.startLine}–L${note.endLine}`;
    prose(`  • ${range}  ${note.body}`, colors.note);
    for (let j = start; j < rows.length; j++) rows[j].note = note;
  }
  if (unit.context) prose(unit.context, colors.text);
  for (const { file, hunks } of resolveUnitFiles(unit, diff)) {
    // The browser places drafts beside a diff line. Give the header a display anchor there.
    const firstHunk = file.hunks.find((hunk) => hunk.lines.length);
    const firstLine = firstHunk?.lines[0];
    const headerSide = firstLine ? sideForLine(firstLine.type) : "RIGHT";
    rows.push({
      text: `${file.status}  ${file.previousPath ? file.previousPath + " → " : ""}${file.path}`,
      color: colors.primary,
      anchor: {
        scope: "file",
        filePath: file.path,
        side: headerSide,
        startLine: 1,
        endLine: 1,
        lineIds: firstHunk ? [lineIdFor(firstHunk.id, 0, headerSide)] : [],
        selectedCode: "",
      },
    });
    for (const note of notes) {
      if (note.filePath === file.path && note.scope === "file") showNote(note);
    }
    if (!hunks.length)
      rows.push({
        text: file.isBinaryOrElided ? "Binary or omitted content" : "No text hunks",
        color: colors.muted,
      });
    for (const hunk of hunks) {
      rows.push({ text: hunk.header, color: colors.muted });
      const fragments = highlight(file.path, hunk);
      hunk.lines.forEach((line, i) => {
        const side = sideForLine(line.type);
        const num = side === "LEFT" ? line.oldLine : line.newLine;
        const id = lineIdFor(hunk.id, i, side);
        const sign = line.type === "del" ? "-" : line.type === "add" ? "+" : " ";
        const prefix = `${String(num ?? "").padStart(5)} ${sign} `;
        const fragment = fragments[i];
        rows.push({
          text: prefix + line.content,
          tokens: fragment ? syntaxTokens(clean(fragment), prefix.length) : undefined,
          color: sign === "+" ? colors.added : sign === "-" ? colors.deleted : undefined,
          anchor:
            num === undefined
              ? undefined
              : {
                  filePath: file.path,
                  side,
                  startLine: num,
                  endLine: num,
                  lineIds: [id],
                  selectedCode: line.content,
                },
        });
        for (const note of notes) {
          if (!note.scope && note.filePath === file.path && note.lineIds.at(-1) === id)
            showNote(note);
        }
      });
    }
  }
  return rows.length ? rows : [{ text: "No matching hunks. Press f for files." }];
}

export function paint(
  text: string,
  width: number,
  color?: string,
  background = colors.background,
  offset = 0,
  tokens?: Token[],
) {
  const { text: visible, start } = viewport(text, width, offset);
  const truncated = text.length > offset + width || /[^ -~]/.test(text);
  const content =
    truncated && stringWidth(clean(text)) > offset + width
      ? clip(visible, Math.max(0, width - 1)) + "…"
      : visible;
  const padding = " ".repeat(Math.max(0, width - stringWidth(content)));
  if (process.env.NO_COLOR !== undefined) return content + padding;
  let output = `\x1b[38;2;${color ?? colors.text};48;2;${background}m`;
  let cursor = 0;
  for (const token of tokens ?? []) {
    const index = Math.max(0, token.start - start);
    if (index >= content.length) break;
    output += content.slice(cursor, index) + `\x1b[38;2;${token.color}m`;
    cursor = index;
  }
  return output + content.slice(cursor) + padding + "\x1b[0m";
}

export function sidebarWidth(width: number) {
  return width < 72 ? 0 : Math.min(42, Math.floor(width * 0.31));
}

export function sidebarCell(
  label: string,
  width: number,
  active = false,
  focused = false,
  prefixLength = 0,
) {
  if (!width) return "";
  const background = active && focused ? colors.selection : colors.panel;
  const nameColor = active ? colors.primary : colors.text;
  const tokens = prefixLength ? [{ start: prefixLength, color: nameColor }] : undefined;
  return (
    paint(label, width - 2, prefixLength ? colors.guide : nameColor, background, 0, tokens) +
    paint("│ ", 2, colors.guide, colors.panel)
  );
}

export function sidebarLabel(
  unit: ReviewUnit,
  grouped: boolean,
  width: number,
  active: boolean,
  count: number,
  indent = "",
) {
  const prefix = indent + (active ? "› " : "  ");
  const suffix = count ? " •" + count : "";
  const title = grouped ? unit.displayTitle || unit.title : unit.title.split("/").at(-1)!;
  const available = Math.max(1, width - 2 - prefix.length - suffix.length);
  const size = stringWidth(clean(title));
  const label =
    size <= available
      ? title
      : grouped
        ? clip(title, available - 1) + "…"
        : "…" + clip(title, available - 1, size - available + 1);
  return prefix + label + suffix;
}

export function sameSide(first: Row, other: Row) {
  return (
    !!first.anchor &&
    !first.anchor.scope &&
    !other.anchor?.scope &&
    first.anchor.filePath === other.anchor?.filePath &&
    first.anchor.side === other.anchor.side
  );
}

export function selectedAnchor(rows: Row[], start: number, end: number): Row["anchor"] {
  const anchor = rows[start].anchor;
  if (start === end && (anchor?.scope === "file" || anchor?.startLine === 1))
    return { ...anchor, scope: "file", selectedCode: "" };
  if (!sameSide(rows[start], rows[end])) return;
  const anchors = rows
    .slice(Math.min(start, end), Math.max(start, end) + 1)
    .flatMap((row) => (sameSide(rows[start], row) ? [row.anchor!] : []));
  return {
    ...anchors[0],
    endLine: anchors.at(-1)!.endLine,
    lineIds: anchors.flatMap((a) => a.lineIds),
    selectedCode: anchors.map((a) => a.selectedCode).join("\n"),
  };
}
