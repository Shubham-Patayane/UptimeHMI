import {
  acceptsTag,
  buttonAccepts,
  pageActions,
  type Page,
  type Widget,
} from "@uptimehmi/model/screens.ts";
import type { Tag } from "@uptimehmi/model/tags.ts";

type Options = {
  surface: Page;
  /** A widget id, "" for none or null for the first widget. */
  selection: string | null;
  group: readonly string[];
  hidden: ReadonlySet<string>;
  catalog: readonly Tag[];
};

const fits = (widget: Widget, tag: Tag) =>
  widget.kind === "button" ? buttonAccepts(widget.action, tag) : acceptsTag(widget.kind, tag);

/** The widgets picked in the designer, and what may be done with them. */
export function selectionOf({ surface, selection, group, hidden, catalog }: Options) {
  const { widgets, layers } = surface;
  const index = selection === null ? 0 : widgets.findIndex((w) => w.id === selection);
  const selected: Widget | undefined = widgets[index];
  const chosen = widgets.filter((w) => w === selected || group.includes(w.id));
  const locked = (id: string) => layers.find((l) => l.id === id)?.locked;
  return {
    index,
    selected,
    chosen,
    editable: chosen.filter((w) => !hidden.has(w.layer) && !locked(w.layer)),
    /** The tag of the selected widget, when it exists and fits. */
    binding: selected && catalog.find((t) => t.id === selected.tag && fits(selected, t)),
    pageButton:
      selected?.kind === "button" && (pageActions as readonly string[]).includes(selected.action),
  };
}

/** The set with the id added, or removed when it was there. */
export function toggled(ids: ReadonlySet<string>, id: string): ReadonlySet<string> {
  const next = new Set(ids);
  if (!next.delete(id)) next.add(id);
  return next;
}
