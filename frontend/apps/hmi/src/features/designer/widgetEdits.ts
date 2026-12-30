import type { RefObject } from "react";
import { newId } from "@uptimehmi/model/newId.ts";
import type { Source } from "@uptimehmi/model/opc.ts";
import {
  limits,
  type Component,
  type Kind,
  type Layout,
  type Page,
  type PipePoint,
  type Widget,
} from "@uptimehmi/model/screens.ts";
import type { Tag } from "@uptimehmi/model/tags.ts";
import { fit, fitAround, within, type Box, type Size } from "@uptimehmi/screens/layout/boxes.ts";
import { createInstance, makeComponent } from "@uptimehmi/screens/layout/components.ts";
import { cloneWidgets, reshape } from "@uptimehmi/screens/layout/design.ts";
import { createPipe, reroute } from "@uptimehmi/screens/layout/pipeRoutes.ts";
import { createPluginWidget, createWidget } from "@uptimehmi/screens/layout/createWidget.ts";
import { arrangeBoxes, type Arrange } from "@uptimehmi/screens/layout/arrange.ts";
import type { PluginManifest } from "@uptimehmi/screens/plugins/customWidgets.ts";

/** What was copied, and the size of the page it came from. */
export type Clipboard = { widgets: Widget[]; from: Size };

type Options = {
  current: Layout;
  page: Page;
  /** What the canvas edits, in the shape of a page. */
  surface: Page;
  selected: Widget | undefined;
  chosen: Widget[];
  /** The chosen widgets that are not on a locked or hidden layer. */
  editable: Widget[];
  source: Source;
  catalog: Tag[];
  /** Components that may be placed on this surface. */
  placeable: Component[];
  /** The layer new widgets join. */
  layer: string;
  hidden: ReadonlySet<string>;
  clipboard: RefObject<Clipboard>;
  change: (
    next: Layout,
    nextPage?: string,
    nextSelection?: string | null,
    typing?: boolean,
    nextGroup?: readonly string[],
  ) => void;
  withSurface: (patch: Partial<Page>) => Layout;
  updatePage: (
    patch: Partial<Page>,
    id?: string | null,
    typing?: boolean,
    ids?: readonly string[],
  ) => void;
  setNotice: (text: string) => void;
};

/** Edits of the widgets on the canvas. Each one is a single undo step. */
export function widgetEdits({
  current,
  page,
  surface,
  selected,
  chosen,
  editable,
  source,
  catalog,
  placeable,
  layer,
  hidden,
  clipboard,
  change,
  withSurface,
  updatePage,
  setNotice,
}: Options) {
  const { widgets } = surface;
  const { components } = current;
  const targets = chosen.length > 1 ? editable : chosen;

  function add(kind: Kind, at?: { x: number; y: number }) {
    if (widgets.length >= limits.widgets) return;
    const widget = createWidget(kind, source, surface, layer, at);
    updatePage({ widgets: [...widgets, widget] }, widget.id);
  }

  function addPlugin(plugin: PluginManifest, at?: { x: number; y: number }) {
    if (widgets.length >= limits.widgets) return;
    const widget = createPluginWidget(plugin, source, surface, layer, at);
    updatePage({ widgets: [...widgets, widget as Widget] }, widget.id);
  }

  function addInstance(id: string, at?: { x: number; y: number }) {
    const definition = placeable.find((c) => c.id === id);
    if (!definition || widgets.length >= limits.widgets) return;
    const widget = createInstance(definition, catalog, surface, layer, newId(), at);
    updatePage({ widgets: [...widgets, widget] }, widget.id);
  }

  function addPipe(points: PipePoint[]) {
    if (widgets.length >= limits.widgets) return;
    const widget = createPipe(points, surface, layer);
    updatePage({ widgets: [...widgets, widget] }, widget.id);
  }

  function bendPipe(id: string, points: PipePoint[]) {
    updatePage({
      widgets: widgets.map((w) =>
        w.id === id && w.kind === "pipe" ? reroute(w, points, surface) : w,
      ),
    });
  }

  // The selection becomes a new component definition and one instance, bound to the same tags, takes its place.
  function makeFromSelection() {
    if (!editable.length) return;
    try {
      const made = makeComponent(editable, catalog, components, {
        component: newId(),
        instance: newId(),
      });
      const at = widgets.findIndex((w) => editable.includes(w));
      const rest = widgets.filter((w) => !editable.includes(w));
      const placed = { ...made.instance, ...fitAround(surface, made.instance) };
      const next = withSurface({ widgets: [...rest.slice(0, at), placed, ...rest.slice(at)] });
      change(
        { ...next, components: [...next.components, made.component] },
        page.id,
        placed.id,
        false,
        [placed.id],
      );
      setNotice(
        `Made “${made.component.name}” with ${made.component.params.length} parameters. ` +
          "Open it from Components to rename it or adjust its parameters.",
      );
    } catch (err) {
      setNotice((err as Error).message);
    }
  }

  function move(boxes: ReadonlyMap<string, Box>) {
    updatePage({
      widgets: widgets.map((w) => (boxes.has(w.id) ? reshape(w, boxes.get(w.id)!) : w)),
    });
  }

  function arrange(op: Arrange) {
    if (editable.length < 2) return;
    const next = arrangeBoxes(
      editable,
      op,
      selected && editable.includes(selected) ? selected : editable[0],
    );
    const keep = editable.every((w) => within(surface, w)) ? fit : fitAround;
    move(new Map(editable.map((w, i) => [w.id, keep(surface, next[i])])));
  }

  // Each copy lands right above its original in paint order.
  function duplicate() {
    const copies = cloneWidgets(targets, surface);
    if (!copies.length) return;
    const after = new Map(copies.map((c, i) => [targets[i].id, c]));
    const primary = (selected && after.get(selected.id)) ?? copies.at(-1)!;
    updatePage(
      { widgets: widgets.flatMap((w) => (after.has(w.id) ? [w, after.get(w.id)!] : [w])) },
      primary.id,
      false,
      copies.map((c) => c.id),
    );
  }

  function removeWidget() {
    if (chosen.length > 1) {
      if (editable.length)
        updatePage({ widgets: widgets.filter((w) => !editable.includes(w)) }, "", false, []);
      return;
    }
    const index = widgets.findIndex((w) => w === selected);
    updatePage(
      { widgets: widgets.filter((w) => w !== selected) },
      widgets[index + 1]?.id ?? widgets[index - 1]?.id ?? "",
    );
  }

  function copy() {
    if (targets.length) clipboard.current = { widgets: targets, from: surface };
  }

  // Pasted widgets keep their layer when this page has it unlocked and visible, else join the active layer.
  function paste() {
    const usable = (id: string) =>
      surface.layers.some((l) => l.id === id && !l.locked) && !hidden.has(id);
    const copies = cloneWidgets(
      clipboard.current.widgets.map((w) => (usable(w.layer) ? w : { ...w, layer })),
      surface,
      clipboard.current.from,
    );
    if (!copies.length) return;
    clipboard.current = { widgets: copies, from: surface };
    updatePage(
      { widgets: [...widgets, ...copies] },
      copies.at(-1)!.id,
      false,
      copies.map((c) => c.id),
    );
  }

  function setLayerOf(items: Widget[], id: string) {
    updatePage({ widgets: widgets.map((w) => (items.includes(w) ? { ...w, layer: id } : w)) });
  }

  return {
    add,
    addPlugin,
    addInstance,
    addPipe,
    bendPipe,
    makeFromSelection,
    move,
    arrange,
    duplicate,
    removeWidget,
    copy,
    paste,
    setLayerOf,
  };
}
