import type { Layout } from "@uptimehmi/model/screens.ts";

/** The draft of a layout and its steps back and forth. */

export type Snapshot = { layout: Layout; pageId: string; selection: string | null };
export type Draft = {
  base: string;
  past: Snapshot[];
  present: Snapshot;
  future: Snapshot[];
};

// Navigation is not itself an edit. Remember where each edit happened for undo/redo.
export function record(
  draft: Draft | null,
  before: Snapshot,
  after: Snapshot,
  merge = false,
): Draft {
  const past = draft?.past ?? [];
  return {
    base: draft?.base ?? JSON.stringify(before.layout),
    past: merge && past.length ? past : [...past.slice(-59), before],
    present: after,
    future: [],
  };
}

export function travel(draft: Draft, direction: "undo" | "redo"): Draft {
  const from = direction === "undo" ? "past" : "future";
  const to = direction === "undo" ? "future" : "past";
  const present = draft[from].at(-1);
  if (!present) return draft;
  return {
    ...draft,
    present,
    [from]: draft[from].slice(0, -1),
    [to]: [...draft[to], draft.present],
  };
}
