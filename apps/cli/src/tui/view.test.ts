import { stripVTControlCharacters } from "node:util";
import { expect, it } from "vitest";
import {
  buildFileReviewPlan,
  formatAgentPrompt,
  formatNotesMarkdown,
  parseDiff,
} from "@guided-review/core";
import { fileSidebar } from "./session";
import { colors } from "./theme";
import { clip, paint, reviewRows, selectedAnchor, sidebarCell } from "./view";

it("anchors notes to the original diff and keeps terminal controls out of the display", () => {
  const diff = parseDiff(
    [
      "diff --git a/a b/a",
      "--- a/a",
      "+++ b/a",
      "@@ -1 +1 @@",
      "-before",
      "+新\x1b]52;c;payload\x07",
    ].join("\n"),
  );
  const unit = buildFileReviewPlan(diff).units[0];
  unit.files.push({ ...unit.files[0], fileId: "invented" });
  const rows = reviewRows(unit, diff, [], 60);
  const anchors = rows.flatMap((row) => (row.anchor && !row.anchor.scope ? [row.anchor] : []));
  expect(anchors.map((a) => a.side)).toEqual(["LEFT", "RIGHT"]);
  expect(clip(anchors[1].selectedCode, 3)).toBe("新 ");
  const note = { ...anchors[0], id: "draft", body: "Keep this" };
  const annotated = reviewRows(unit, diff, [note], 60);
  const deleted = annotated.findIndex((row) => row.anchor?.selectedCode === "before");
  expect(annotated[deleted + 1].note).toEqual(note);
});

it("captures a backward selection in source order without inline notes or deleted lines", () => {
  const diff = parseDiff(
    "diff --git a/a b/a\n--- a/a\n+++ b/a\n@@ -1,2 +1,2 @@\n same\n-old\n+new",
  );
  const unit = buildFileReviewPlan(diff).units[0];
  const first = reviewRows(unit, diff, [], 60).find(
    (row) => row.anchor && !row.anchor.scope,
  )!.anchor!;
  const rows = reviewRows(unit, diff, [{ ...first, id: "existing", body: "check this" }], 60);
  const start = rows.findIndex((row) => row.anchor?.selectedCode === "same");
  const end = rows.findIndex((row) => row.anchor?.selectedCode === "new");
  expect(selectedAnchor(rows, end, start)).toMatchObject({
    startLine: 1,
    endLine: 2,
    selectedCode: "same\nnew",
    side: "RIGHT",
    lineIds: [...first.lineIds, ...rows[end].anchor!.lineIds],
  });
  expect(selectedAnchor(rows, start, end - 1)).toBeUndefined();
});

it("exports the header and line one as file suggestions, keeping explicit ranges intact", () => {
  const diff = parseDiff(
    "diff --git a/a.ts b/a.ts\n--- a/a.ts\n+++ b/a.ts\n@@ -1,2 +1,2 @@\n const x = 1;\n-old\n+new",
  );
  const unit = buildFileReviewPlan(diff).units[0];
  const rows = reviewRows(unit, diff, [], 60);
  const first = rows.findIndex((row) => row.anchor?.selectedCode === "const x = 1;");
  for (const index of [0, first]) {
    const note = { ...selectedAnchor(rows, index, index)!, id: "draft", body: "Split this module" };
    expect(reviewRows(unit, diff, [note], 60)[1].note).toEqual(note);
    expect(formatAgentPrompt([note])).toContain("### `a.ts` (whole file)");
    expect(formatAgentPrompt([note])).not.toContain("Selected code");
    expect(formatNotesMarkdown([note])).toContain("## a.ts\n");
  }
  const range = selectedAnchor(rows, first, rows.length - 1)!;
  expect(formatAgentPrompt([{ ...range, body: "Check both" }])).toContain("(L1–L2)");
});

it("keeps syntax colors aligned after clipping escaped and wide source text", () => {
  const diff = parseDiff(
    'diff --git a/a.ts b/a.ts\n--- a/a.ts\n+++ b/a.ts\n@@ -0,0 +1 @@\n+const x = "新<&"; // hi',
  );
  const row = reviewRows(buildFileReviewPlan(diff).units[0], diff, [], 60).at(-1)!;
  const rendered = paint(row.text, 40, row.color, colors.selection, 14, row.tokens);
  expect(stripVTControlCharacters(rendered).trimEnd()).toBe('x = "新<&"; // hi');
  if (process.env.NO_COLOR === undefined) {
    expect(rendered).toContain(`48;2;${colors.selection}m`);
    expect(rendered).toContain(`\x1b[38;2;${colors.muted}m// hi`);
    expect(rendered).not.toContain("\x1b[7;");
  }
});

it("keeps sidebar file jumps in web tree order across nested folders", () => {
  const diff = parseDiff(
    ["z", "src/b", "src/lib/a"]
      .map(
        (path) =>
          `diff --git a/${path} b/${path}\n--- a/${path}\n+++ b/${path}\n@@ -1 +1 @@\n-old\n+new`,
      )
      .join("\n"),
  );
  const tree = fileSidebar(diff);
  expect(tree.files.map((file) => file.path)).toEqual(["src/lib/a", "src/b", "z"]);
  expect(tree.positions.map((pos) => tree.entries[pos].index)).toEqual([0, 1, 2]);
  expect(tree.positions).toEqual([2, 3, 4]);
  const cell = sidebarCell("│ │ › a", 12, true, true, 4);
  expect(stripVTControlCharacters(cell)).toBe("│ │ › a   │ ");
  if (process.env.NO_COLOR === undefined) {
    expect(cell).toContain(`38;2;${colors.guide};48;2;${colors.selection}m│ │ `);
    expect(cell).toContain(`38;2;${colors.primary}m› a`);
  }
});
