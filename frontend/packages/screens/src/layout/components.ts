import {
  acceptsTag,
  baseLayer,
  bindingAccepts,
  buttonAccepts,
  defaultStyle,
  isPluginWidget,
  limits,
  paramPrefix,
  type Component,
  type Layer,
  type Layout,
  type Page,
  type Param,
  type Widget,
} from "@uptimehmi/model/screens.ts";
import { parseExpression } from "@uptimehmi/model/expressions.ts";
import type { Tag } from "@uptimehmi/model/tags.ts";
import { placeAt } from "./boxes.ts";
import { freeSpot } from "./createWidget.ts";
import { bounds, snap } from "./arrange.ts";

type Instance = Extract<Widget, { kind: "component" }>;

// Every tag id a widget reads or writes, including the tags bound to an instance's parameters.
export function widgetTags(widget: Widget): string[] {
  const own = widget.tag ? [widget.tag] : [];
  const shown = widget.behavior?.showWhile?.tag;
  const bound: string[] = shown ? [shown] : [];
  for (const bind of Object.values(widget.binds ?? {})) {
    if (bind.from === "tag") bound.push(bind.tag);
    if (bind.from === "expr") {
      try {
        bound.push(...parseExpression(bind.expr).refs);
      } catch {
        /* An invalid expression shows nothing. */
      }
    }
  }
  if (widget.kind === "table") return [...own, ...widget.columns, ...bound];
  if (widget.kind === "barchart") return [...widget.bars.map((b) => b.tag), ...bound];
  if (widget.kind === "diagram")
    return [...widget.items.map((i) => i.tag), ...widget.pipes.map((p) => p.tag), ...bound];
  if (widget.kind === "component")
    return [...Object.values(widget.bindings).filter(Boolean), ...bound];
  if (widget.kind === "svg") return [...widget.bindings.map((b) => b.tag), ...bound];
  return [...own, ...bound];
}

const inferredTag = /^[\w-]{1,64}$/;

// Tags a custom widget names in its own config: the bound tag, plus string props that look like tag ids.
export function customWidgetTags(
  widget: Widget & { plugin: string; props: Record<string, unknown> },
): string[] {
  const found = new Set<string>();
  if (widget.tag) found.add(widget.tag);
  for (const value of Object.values(widget.props)) {
    if (typeof value === "string" && inferredTag.test(value)) found.add(value);
  }
  return [...found];
}

// Every tag a page shows at runtime: its widgets, expressions and layers, its template, and the pages and components
// it embeds or opens as a pop-up. Custom widgets stay on that scoped list: declared plugin tags, otherwise the tags
// inferred from the widget config. A plugin that omitted `tags` still runs; the panel fills its `values` separately.
export function pageTags(
  layout: Layout,
  page: Page,
  pluginTags?: (plugin: string) => readonly string[] | null,
): string[] | null {
  const found = new Set<string>();
  const seen = new Set<string>();
  const visit = (surface: Pick<Page, "layers" | "widgets">) => {
    for (const layer of surface.layers) found.add(layer.tag);
    for (const widget of surface.widgets) {
      if (isPluginWidget(widget) && "plugin" in widget && "props" in widget) {
        const declared = pluginTags?.(widget.plugin);
        if (declared) for (const tag of declared) found.add(tag);
        else for (const tag of customWidgetTags(widget)) found.add(tag);
      }
      for (const tag of widgetTags(widget)) found.add(tag);
      if (widget.style?.expression) {
        try {
          for (const ref of parseExpression(widget.style.expression).refs) found.add(ref);
        } catch {
          /* An invalid expression shows nothing. */
        }
      }
      if (
        widget.kind === "embed" ||
        (widget.kind === "nav" && widget.mode === "dialog") ||
        (widget.kind === "button" && widget.action === "dialog")
      )
        visitPage(layout.pages.find((p) => p.id === widget.target));
      const click = widget.behavior?.click;
      if (click?.action === "dialog") visitPage(layout.pages.find((p) => p.id === click.target));
      if (widget.kind === "component" && !seen.has(`component:${widget.component}`)) {
        seen.add(`component:${widget.component}`);
        const component = layout.components.find((c) => c.id === widget.component);
        if (component) visit(component);
      }
    }
  };
  const visitPage = (target: Page | undefined, withTemplate = false) => {
    if (!target || seen.has(target.id)) return;
    seen.add(target.id);
    visit(target);
    if (withTemplate && target.useTemplate && layout.template) visit(layout.template);
  };
  visitPage(page, true);
  return [...found].filter((tag) => tag && !tag.startsWith(paramPrefix)).sort();
}

export function mapWidgetTags(widget: Widget, swap: (id: string) => string): Widget {
  const tag = widget.tag && swap(widget.tag);
  const binds =
    widget.binds &&
    Object.fromEntries(
      Object.entries(widget.binds).map(([key, bind]) => [
        key,
        bind.from === "tag" ? { ...bind, tag: swap(bind.tag) } : bind,
      ]),
    );
  widget = binds ? { ...widget, binds } : widget;
  const { behavior } = widget;
  if (behavior?.showWhile) {
    const showWhile = { ...behavior.showWhile, tag: swap(behavior.showWhile.tag) };
    widget = { ...widget, behavior: { ...behavior, showWhile } };
  }
  if (widget.kind === "table") return { ...widget, tag, columns: widget.columns.map(swap) };
  if (widget.kind === "barchart")
    return { ...widget, bars: widget.bars.map((b) => ({ ...b, tag: swap(b.tag) })) };
  if (widget.kind === "diagram") {
    return {
      ...widget,
      items: widget.items.map((i) => ({ ...i, tag: swap(i.tag) })),
      pipes: widget.pipes.map((p) => ({ ...p, tag: swap(p.tag) })),
    };
  }
  if (widget.kind === "component") {
    return {
      ...widget,
      bindings: Object.fromEntries(
        Object.entries(widget.bindings).map(([k, v]) => [k, v && swap(v)]),
      ),
    };
  }
  if (widget.kind === "svg")
    return { ...widget, bindings: widget.bindings.map((b) => ({ ...b, tag: swap(b.tag) })) };
  return { ...widget, tag };
}

export const mapLayerTags = (layers: Layer[], swap: (id: string) => string): Layer[] =>
  layers.map((l) => (l.tag ? { ...l, tag: swap(l.tag) } : l));

// Parameters are replaced by the bound tag ids; an unbound parameter leaves the widget without a binding.
export function bindComponent(
  component: Pick<Component, "layers" | "widgets">,
  bindings: Record<string, string>,
) {
  const swap = (id: string) =>
    id.startsWith(paramPrefix) ? (bindings[id.slice(paramPrefix.length)] ?? "") : id;
  return {
    layers: mapLayerTags(component.layers, swap),
    widgets: component.widgets.map((w) => mapWidgetTags(w, swap)),
  };
}

// True when `from` is `target` or shows it through nested instances, so placing `from` in `target` would recurse.
export function reaches(
  components: readonly Component[],
  from: string,
  target: string,
  seen = new Set<string>(),
): boolean {
  if (from === target) return true;
  if (seen.has(from)) return false;
  seen.add(from);
  const component = components.find((c) => c.id === from);
  return !!component?.widgets.some(
    (w) => w.kind === "component" && reaches(components, w.component, target, seen),
  );
}

const idPattern = /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}$/;

// Shared prefix up to its last separator, e.g. `m1_` for m1_running and m1_speed.
export function tagPrefix(ids: readonly string[]): string {
  if (!ids.length) return "";
  let prefix = ids[0];
  for (const id of ids) while (!id.startsWith(prefix)) prefix = prefix.slice(0, -1);
  const cut = Math.max(prefix.lastIndexOf("_"), prefix.lastIndexOf("-"));
  return cut < 0 ? "" : prefix.slice(0, cut + 1);
}

function needsWrite(widget: Widget, tag: Tag | undefined): boolean {
  if (
    !tag ||
    widget.kind === "component" ||
    widget.kind === "diagram" ||
    widget.kind === "table" ||
    widget.kind === "barchart"
  ) {
    return false;
  }
  const readOnly = { ...tag, writable: false };
  return widget.kind === "button"
    ? buttonAccepts(widget.action, tag) && !buttonAccepts(widget.action, readOnly)
    : acceptsTag(widget.kind, tag) && !acceptsTag(widget.kind, readOnly);
}

// Turns a selection into a component: each distinct tag becomes a parameter, named after the tag without the
// prefix the selection shares, and one instance bound to those same tags takes the selection's place.
export function makeComponent(
  selection: readonly Widget[],
  catalog: readonly Tag[],
  components: readonly Component[],
  ids: { component: string; instance: string },
): { component: Component; instance: Instance } {
  if (!selection.length) throw new Error("Select the widgets to turn into a component");
  if (components.length >= limits.components)
    throw new Error(`Use up to ${limits.components} components`);
  const refs = [...new Set(selection.flatMap(widgetTags))];
  if (refs.length > limits.params)
    throw new Error(`A component takes up to ${limits.params} parameters`);
  const bare = refs.map((ref) =>
    ref.startsWith(paramPrefix) ? ref.slice(paramPrefix.length) : ref,
  );
  const prefix = tagPrefix(bare);
  const taken = new Set<string>();
  const params = refs.map((ref, i): Param => {
    const stem = bare[i].slice(prefix.length);
    const base = idPattern.test(stem) ? stem.slice(0, 56) : `p${i + 1}`;
    let id = base;
    for (let n = 2; taken.has(id); n++) id = `${base}-${n}`;
    taken.add(id);
    const tag = catalog.find((t) => t.id === ref);
    const writable =
      selection.some((w) => w.tag === ref && needsWrite(w, tag)) ||
      selection.some(
        (w) =>
          w.kind === "component" &&
          Object.entries(w.bindings).some(
            ([key, bound]) =>
              bound === ref &&
              components.find((c) => c.id === w.component)?.params.find((p) => p.id === key)
                ?.writable,
          ),
      );
    return {
      id,
      name: (tag?.label ?? id).slice(0, limits.label),
      type: tag?.type ?? "number",
      writable,
    };
  });
  const toParam = new Map(refs.map((ref, i) => [ref, paramPrefix + params[i].id]));
  const box = bounds(selection);
  const width = Math.max(limits.minSize, box.w);
  const height = Math.max(limits.minSize, box.h);
  if (width > limits.screenWidth.max || height > limits.screenHeight.max)
    throw new Error("These widgets are too far apart for one component");
  const widgets = selection.map((w) =>
    mapWidgetTags(
      { ...w, x: w.x - box.x, y: w.y - box.y, layer: baseLayer.id },
      (id) => toParam.get(id) ?? id,
    ),
  );
  let name = "Component";
  for (let n = 2; components.some((c) => c.name.toLowerCase() === name.toLowerCase()); n++)
    name = `Component ${n}`;
  const component: Component = {
    id: ids.component,
    name,
    width,
    height,
    params,
    layers: [{ ...baseLayer }],
    widgets,
  };
  const instance: Instance = {
    id: ids.instance,
    kind: "component",
    label: name,
    tag: "",
    layer: selection[0].layer,
    x: box.x,
    y: box.y,
    w: width,
    h: height,
    style: { ...defaultStyle },
    component: component.id,
    bindings: Object.fromEntries(refs.map((ref, i) => [params[i].id, ref])),
  };
  return { component, instance };
}

// New instances bind each parameter to the first compatible tag, at the component's own size.
export function createInstance(
  component: Component,
  catalog: readonly Tag[],
  page: Page,
  layer: string,
  id: string,
  at?: { x: number; y: number },
): Instance {
  const spot = at
    ? { x: snap(at.x), y: snap(at.y) }
    : freeSpot(page, component.width, component.height);
  return {
    id,
    kind: "component",
    label: component.name,
    tag: "",
    layer,
    style: { ...defaultStyle },
    ...placeAt(page, { ...spot, w: component.width, h: component.height }, at),
    component: component.id,
    bindings: Object.fromEntries(
      component.params.map((p) => [p.id, catalog.find((t) => bindingAccepts(p, t))?.id ?? ""]),
    ),
  };
}

// Binds each parameter to the tag named prefix + parameter id when one fits, e.g. `m2_` binds running to m2_running.
export function bindByPrefix(
  params: readonly Param[],
  catalog: readonly Tag[],
  prefix: string,
  bindings: Record<string, string>,
): Record<string, string> {
  return Object.fromEntries(
    params.map((p) => {
      const tag = catalog.find((t) => t.id === prefix + p.id && bindingAccepts(p, t));
      return [p.id, tag?.id ?? bindings[p.id] ?? ""];
    }),
  );
}

const surfacesOf = (layout: Layout) => [
  ...layout.pages,
  ...layout.components,
  ...(layout.template ? [layout.template] : []),
];

export function countInstances(layout: Layout, id: string): number {
  return surfacesOf(layout).reduce(
    (n, s) => n + s.widgets.filter((w) => w.kind === "component" && w.component === id).length,
    0,
  );
}

// Instances always bind exactly the component's parameters: dropped ones go, new ones start unbound.
export function syncBindings(layout: Layout, component: Component): Layout {
  const sync = (widgets: Widget[]) =>
    widgets.map((w) =>
      w.kind !== "component" || w.component !== component.id
        ? w
        : {
            ...w,
            bindings: Object.fromEntries(
              component.params.map((p) => [p.id, w.bindings[p.id] ?? ""]),
            ),
          },
    );
  return {
    pages: layout.pages.map((p) => ({ ...p, widgets: sync(p.widgets) })),
    components: layout.components.map((c) =>
      c.id === component.id ? component : { ...c, widgets: sync(c.widgets) },
    ),
    template: layout.template && { ...layout.template, widgets: sync(layout.template.widgets) },
  };
}

export function removeComponent(layout: Layout, id: string): Layout {
  const keep = (widgets: Widget[]) =>
    widgets.filter((w) => w.kind !== "component" || w.component !== id);
  return {
    pages: layout.pages.map((p) => ({ ...p, widgets: keep(p.widgets) })),
    components: layout.components
      .filter((c) => c.id !== id)
      .map((c) => ({ ...c, widgets: keep(c.widgets) })),
    template: layout.template && { ...layout.template, widgets: keep(layout.template.widgets) },
  };
}
