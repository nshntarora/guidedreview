import { buildFileReviewPlan, type ReviewPlan, type ReviewTokenUsage } from "@guided-review/core";
import { buildFileTree, type FileDirectory } from "@guided-review/ui/review/fileNavigation";
import type { DraftComment } from "@guided-review/ui/review/commentTypes";
import { hashDiff, type LocalReviewSnapshot } from "../git/localDiff";
import { SessionStore } from "../review/sessionStore";

interface SavedState {
  plan?: ReviewPlan | null;
  planComplete?: boolean;
  planSource?: "files" | "ai" | null;
  tokenUsage?: ReviewTokenUsage | null;
  draftComments?: DraftComment[];
  navigationMode?: "files" | "units";
  selection?: { kind: "unit"; id: string } | { kind: "file"; path: string } | { kind: "summary" };
}

export function fileSidebar(diff: LocalReviewSnapshot["diff"]) {
  const entries: { prefix: string; directory?: string; index?: number }[] = [];
  const positions: number[] = [];
  const files: typeof diff.files = [];
  function visit(directory: FileDirectory, prefix: string) {
    for (const child of directory.directories) {
      entries.push({ prefix, directory: "▾ " + child.name });
      visit(child, prefix + "│ ");
    }
    for (const file of directory.files) {
      positions.push(entries.length);
      entries.push({ prefix, index: files.length });
      files.push(file);
    }
  }
  visit(buildFileTree(diff), "");
  return { entries, positions, files };
}

export async function loadReview(snapshot: LocalReviewSnapshot, store: SessionStore) {
  const hash = hashDiff(snapshot.raw);
  const saved = await store.read(snapshot.sessionKey);
  const stale = !!saved && saved.diffHash !== hash;
  const data: SavedState = saved && !stale ? (saved.data as SavedState) : {};
  const tree = fileSidebar(snapshot.diff);
  const files = buildFileReviewPlan({ ...snapshot.diff, files: tree.files });
  const plan =
    data.planSource === "ai" && data.planComplete !== false && data.plan?.units.length
      ? data.plan
      : null;
  const grouped = !!plan && data.navigationMode !== "files";
  const selection = data.selection;
  const units = grouped ? plan!.units : files.units;
  const index = units.findIndex((u) =>
    selection?.kind === "unit"
      ? u.id === selection.id
      : selection?.kind === "file" && u.title === selection.path,
  );
  return {
    snapshot,
    tree,
    files,
    plan,
    grouped,
    index: Math.max(0, index),
    notes: data.draftComments ?? [],
    usage: data.tokenUsage,
    stale,
    get units() {
      return this.grouped && this.plan ? this.plan.units : this.files.units;
    },
    async save() {
      const unit = this.units[this.index];
      await store.write(snapshot.sessionKey, hash, {
        ...data,
        diff: snapshot.diff,
        prContext: snapshot.context,
        plan: this.plan ?? files,
        planComplete: true,
        planSource: this.plan ? "ai" : "files",
        tokenUsage: this.usage,
        draftComments: this.notes,
        navigationMode: this.grouped ? "units" : "files",
        selection: this.grouped
          ? { kind: "unit", id: unit.id }
          : { kind: "file", path: unit.title },
      });
      this.stale = false;
    },
  };
}
