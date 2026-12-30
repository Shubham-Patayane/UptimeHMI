import { useRef, useState } from "react";
import { parseLayout, type Layout } from "@uptimehmi/model/screens.ts";
import type { Tag } from "@uptimehmi/model/tags.ts";
import { record, travel, type Draft, type Snapshot } from "@uptimehmi/screens/layout/draft.ts";
import { draftState } from "./designerDraft.ts";

type Options = {
  layout: Layout;
  published: Tag[];
  pageId: string;
  setPageId: (id: string) => void;
  online: boolean;
  onSave: (layout: Layout) => Promise<void>;
};

/** The unsaved layout with undo and redo, what is selected in it, and saving it. */
export function useDesignerHistory({
  layout,
  published,
  pageId,
  setPageId,
  online,
  onSave,
}: Options) {
  const [history, setHistory] = useState<Draft | null>(null);
  // A widget id, "" for none (the page tab) or null for the first widget.
  const [selection, select] = useState<string | null>(null);
  const [group, setGroup] = useState<readonly string[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  // Typing in one field is one undo step.
  const textEdit = useRef(false);
  const { dirty, conflict, draft, current } = draftState(history, layout);
  const page = current.pages.find((p) => p.id === pageId) ?? current.pages[0];

  function focusPage(id: string, widget: string | null = null, ids?: readonly string[]) {
    setPageId(id);
    select(widget);
    setGroup(ids ?? (widget ? [widget] : []));
  }

  function pick(ids: string[], primary: string | null = ids.at(-1) ?? "") {
    select(primary);
    setGroup(ids);
  }

  function change(
    next: Layout,
    nextPage = page.id,
    nextSelection = selection,
    typing = false,
    nextGroup = nextPage === page.id && nextSelection === selection ? group : undefined,
  ) {
    if (saving) return;
    const before: Snapshot = { layout: current, pageId: page.id, selection };
    const after: Snapshot = { layout: next, pageId: nextPage, selection: nextSelection };
    setHistory(record(draft, before, after, typing && textEdit.current));
    textEdit.current = typing;
    focusPage(nextPage, nextSelection, nextGroup);
    setError("");
    setNotice("");
  }

  function restore(direction: "undo" | "redo") {
    if (!draft || saving) return;
    const next = travel(draft, direction);
    if (next === draft) return;
    textEdit.current = false;
    setHistory(next);
    focusPage(next.present.pageId, next.present.selection);
    setError("");
  }

  function reset() {
    setHistory(null);
    select(null);
    setError("");
    setNotice("");
  }

  async function save() {
    if (saving || !dirty || conflict || !online) return;
    try {
      const next = parseLayout(current, published);
      setSaving(true);
      await onSave(next);
      setHistory(null);
      setError("");
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSaving(false);
    }
  }

  return {
    dirty,
    conflict,
    draft,
    current,
    page,
    selection,
    group,
    saving,
    error,
    notice,
    setNotice,
    focusPage,
    pick,
    change,
    restore,
    reset,
    save,
    endTyping: () => {
      textEdit.current = false;
    },
  };
}
