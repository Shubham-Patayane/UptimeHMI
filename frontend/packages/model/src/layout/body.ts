import { parseBehavior } from "../behavior.ts";
import { parseBinds } from "../binds.ts";
import { cardKeys, cardOf, isPackedKind, parseCardProps, type CardValue } from "../widgetCards.ts";
import type { Tag } from "../tags.ts";
import { acceptsTag, bindingAccepts, buttonAccepts, isPluginKind, kinds } from "../model.ts";
import type { Layer, Param, Widget } from "../widgetTypes.ts";
import {
  buttonActions,
  clockFormats,
  extraWidgetKeys,
  limits,
  navModes,
  orientations,
  pageActions,
  trendMinutes,
} from "../layoutSchema.ts";
import { fields, isRecord, pageTarget, text, uniqueId, whole } from "./check.ts";
import {
  diagram,
  parseBarChart,
  parseCamera,
  parseColumns,
  parseCustom,
  parseImage,
  parseOptionList,
  parsePipe,
  parseSvg,
} from "./parts.ts";
import { parseStyle } from "./style.ts";

function drawnCardProps(kind: string, widget: Record<string, unknown>): Record<string, CardValue> {
  const card = cardOf(kind);
  if (!card || card.packed || !card.fields.length) return {};
  if (
    [
      "trend",
      "button",
      "nav",
      "image",
      "clock",
      "alarmlist",
      "pipe",
      "svg",
      "camera",
      "recipe",
    ].includes(kind)
  ) {
    return {};
  }
  return parseCardProps(
    Object.fromEntries(card.fields.map((field) => [field.key, widget[field.key]])),
    card,
  );
}

export function parseLayer(raw: unknown, catalog: Tag[], seen: Set<string>): Layer {
  const layer = fields(raw, ["id", "name", "tag", "locked"]);
  const id = uniqueId(layer.id, seen);
  const name = text(layer.name, "Layer name", limits.name);
  if (typeof layer.locked !== "boolean") throw new Error("Layer lock must be true or false");
  if (layer.tag !== "" && !catalog.some((t) => t.id === layer.tag && t.type === "boolean")) {
    throw new Error(`Layer ${name} needs an on/off tag or none`);
  }
  return { id, name, tag: String(layer.tag), locked: layer.locked };
}

export type ComponentHead = { name: string; params: Param[] };
export type Surface = { name: string; width: number; height: number; noun: string };

export function parseBindings(
  value: unknown,
  head: ComponentHead,
  catalog: Tag[],
  name: string,
): Record<string, string> {
  if (
    !isRecord(value) ||
    Object.keys(value).length !== head.params.length ||
    !head.params.every((p) => Object.hasOwn(value, p.id))
  ) {
    throw new Error(`Bind every parameter of ${head.name} on ${name}`);
  }
  return Object.fromEntries(
    head.params.map((param) => {
      const tag = catalog.find((t) => t.id === value[param.id]);
      if (!tag || !bindingAccepts(param, tag)) {
        throw new Error(
          `Parameter ${param.name} of ${head.name} on ${name} needs a compatible tag`,
        );
      }
      return [param.id, tag.id];
    }),
  );
}

// Pages, component definitions and the template share one body: layers plus widgets that fit the surface.
export function parseBody(
  raw: Record<string, unknown>,
  surface: Surface,
  catalog: Tag[],
  heads: ReadonlyMap<string, ComponentHead>,
): { layers: Layer[]; widgets: Widget[] } {
  const { name, width, height, noun } = surface;
  if (!Array.isArray(raw.layers) || !raw.layers.length || raw.layers.length > limits.layers) {
    throw new Error(`Use 1–${limits.layers} layers per ${noun}`);
  }
  const layerIds = new Set<string>();
  const layers = Array.from(raw.layers, (item) => parseLayer(item, catalog, layerIds));
  if (!Array.isArray(raw.widgets) || raw.widgets.length > limits.widgets) {
    throw new Error(`Use up to ${limits.widgets} widgets per ${noun}`);
  }
  const widgetIds = new Set<string>();
  const widgets = Array.from(raw.widgets, (item): Widget => {
    const raw =
      item && typeof item === "object" && !Array.isArray(item)
        ? (item as Record<string, unknown>)
        : undefined;
    const kindName = typeof raw?.kind === "string" ? raw.kind : "";
    const listed = kinds.find((k) => k === kindName);
    // A plugin id is accepted only when the widget also carries plugin and props, so an unknown kind still fails as a binding.
    const pluginKind =
      isPluginKind(kindName) &&
      (kindName === "custom" || (raw && "plugin" in raw && "props" in raw))
        ? kindName
        : undefined;
    const kind = listed ?? pluginKind;
    if (!kind) throw new Error(`Invalid widget binding on ${name}`);
    const keys = ["id", "kind", "label", "tag", "layer", "x", "y", "w", "h", "style"];
    keys.push(...extraWidgetKeys(kind).filter((key) => !keys.includes(key)));
    keys.push(...cardKeys(kind).filter((key) => !keys.includes(key)));
    if (raw) keys.push(...["binds", "behavior"].filter((key) => key in raw));
    if (raw && kind === "pipe" && "arrows" in raw) keys.push("arrows");
    const widget = fields(item, keys);
    if (typeof widget.layer !== "string" || !layerIds.has(widget.layer)) {
      throw new Error(`A widget on ${name} is on an unknown layer`);
    }
    const { minSize, outside: room } = limits;
    // The designer lets widgets be parked beside the page; operators only get what is on it.
    const outside = `Widgets on ${name} must stay within ${room} px of the ${width}×${height} screen`;
    const x = whole(widget.x, -room, width + room - minSize, outside);
    const y = whole(widget.y, -room, height + room - minSize, outside);
    const base = {
      id: uniqueId(widget.id, widgetIds),
      label: text(widget.label, `Widget label on ${name}`, limits.label),
      layer: widget.layer,
      x,
      y,
      w: whole(widget.w, minSize, width + room - x, outside),
      h: whole(widget.h, minSize, height + room - y, outside),
      style: parseStyle(widget.style),
    };
    if (kind === "diagram") {
      if (widget.tag !== "") throw new Error(`Diagram on ${name} has no single tag`);
      return { ...base, tag: "", kind, ...diagram(widget, catalog) };
    }
    if (kind === "pipe") {
      if (widget.tag !== "" && !catalog.some((t) => t.id === widget.tag)) {
        throw new Error(`Invalid widget binding on ${name}`);
      }
      return { ...base, tag: String(widget.tag), kind, ...parsePipe(widget, base.w, base.h) };
    }
    if (kind === "label" || kind === "rect") {
      if (widget.tag !== "") throw new Error(`A ${kind} widget on ${name} has no tag`);
      return { ...base, tag: "", kind };
    }
    if (kind === "nav") {
      if (widget.tag !== "") throw new Error(`A page link on ${name} has no tag`);
      const target = pageTarget(widget.target, "Page link target must be a page id or empty");
      const mode = navModes.find((m) => m === widget.mode);
      if (!mode) throw new Error("Page link mode must be page or dialog");
      return { ...base, tag: "", kind, target, mode };
    }
    if (kind === "embed" || kind === "separator") {
      if (widget.tag !== "") throw new Error(`A ${kind} widget on ${name} has no tag`);
      if (kind === "embed") {
        return {
          ...base,
          tag: "",
          kind,
          target: pageTarget(widget.target, "Embedded page target must be a page id or empty"),
        };
      }
      const orientation = orientations.find((o) => o === widget.orientation);
      if (!orientation) throw new Error("Separator orientation must be horizontal or vertical");
      return { ...base, tag: "", kind, orientation };
    }
    if (
      kind === "image" ||
      kind === "clock" ||
      kind === "alarmlist" ||
      kind === "table" ||
      kind === "barchart"
    ) {
      if (widget.tag !== "") throw new Error(`A ${kind} widget on ${name} has no tag`);
      const tagless = { ...base, tag: "" };
      if (kind === "image") return { ...tagless, kind, ...parseImage(widget) };
      if (kind === "table")
        return { ...tagless, kind, columns: parseColumns(widget.columns, catalog) };
      if (kind === "barchart") return { ...tagless, kind, ...parseBarChart(widget, catalog) };
      if (kind === "alarmlist") {
        return {
          ...tagless,
          kind,
          maxRows: whole(
            widget.maxRows,
            1,
            limits.alarmRows,
            `Alarm list rows must be 1–${limits.alarmRows}`,
          ),
        };
      }
      const format = clockFormats.find((f) => f === widget.format);
      if (!format) throw new Error(`Clock format must be ${clockFormats.join(", ")}`);
      return { ...tagless, kind, format };
    }
    if (kind === "svg" || kind === "camera") {
      if (widget.tag !== "") throw new Error(`A ${kind} widget on ${name} has no tag`);
      return kind === "svg"
        ? { ...base, tag: "", kind, ...parseSvg(widget, catalog) }
        : { ...base, tag: "", kind, ...parseCamera(widget) };
    }
    if (isPluginKind(kind)) {
      if (widget.tag !== "" && !catalog.some((t) => t.id === widget.tag))
        throw new Error(`Invalid widget binding on ${name}`);
      const parsed = parseCustom(widget);
      if (kind !== "custom" && parsed.plugin && parsed.plugin !== kind) {
        throw new Error(`Plugin widget ${kind} must use plugin ${kind}`);
      }
      const plugin = kind === "custom" ? parsed.plugin : parsed.plugin || kind;
      return { ...base, tag: String(widget.tag), kind, plugin, props: parsed.props } as Widget;
    }
    if (kind === "component") {
      if (widget.tag !== "") throw new Error(`A component widget on ${name} has no tag`);
      const head = typeof widget.component === "string" ? heads.get(widget.component) : undefined;
      if (!head) throw new Error(`A component widget on ${name} needs a known component`);
      return {
        ...base,
        tag: "",
        kind,
        component: String(widget.component),
        bindings: parseBindings(widget.bindings, head, catalog, name),
      };
    }
    if (kind === "button") {
      const action = buttonActions.find((a) => a === widget.action);
      if (!action)
        throw new Error("Button action must be momentary, toggle, write, nav, or dialog");
      const target = pageTarget(widget.target, "Button target must be a page id or empty");
      const { writeValue } = widget;
      if (typeof writeValue !== "number" || !Number.isFinite(writeValue)) {
        throw new Error("Button value must be a finite number");
      }
      const tag = catalog.find((t) => t.id === widget.tag);
      const unbound = (pageActions as readonly string[]).includes(action) && widget.tag === "";
      if (!unbound && (!tag || !buttonAccepts(action, tag)))
        throw new Error(`Invalid widget binding on ${name}`);
      return { ...base, tag: tag?.id ?? "", kind, action, target, writeValue };
    }
    if (kind === "recipe") {
      if (widget.tag !== "") throw new Error(`A preset picker on ${name} has no tag`);
      if (typeof widget.confirm !== "boolean")
        throw new Error("Preset picker confirm must be true or false");
      return { ...base, tag: "", kind, confirm: widget.confirm };
    }
    const packed = cardOf(kind);
    if (packed?.packed) {
      const tag = typeof widget.tag === "string" ? widget.tag : "";
      if (packed.bind === "none" && tag !== "")
        throw new Error(`A ${kind} widget on ${name} has no tag`);
      if (packed.bind === "optional") {
        if (tag !== "" && !catalog.some((t) => t.id === tag))
          throw new Error(`Invalid widget binding on ${name}`);
      } else if (packed.bind !== "none") {
        const bound = catalog.find((t) => t.id === tag);
        const fits =
          bound &&
          (packed.bind === "any" ||
            (packed.bind === "writable" ? bound.writable : bound.type === packed.bind));
        if (!fits) throw new Error(`Invalid widget binding on ${name}`);
      }
      return { ...base, tag, kind, props: parseCardProps(widget.props, packed) } as Widget;
    }
    if (packed && !packed.packed && (packed.bind === "none" || packed.bind === "optional")) {
      const tag = typeof widget.tag === "string" ? widget.tag : "";
      if (packed.bind === "none" && tag !== "")
        throw new Error(`A ${kind} widget on ${name} has no tag`);
      if (tag !== "" && !catalog.some((t) => t.id === tag && acceptsTag(kind, t))) {
        throw new Error(`Invalid widget binding on ${name}`);
      }
      return { ...base, tag, kind, ...drawnCardProps(kind, widget) } as Widget;
    }
    const tag = catalog.find((t) => t.id === widget.tag);
    if (!tag || !acceptsTag(kind, tag)) throw new Error(`Invalid widget binding on ${name}`);
    const bound = { ...base, tag: tag.id };
    if (kind === "dropdown" || kind === "segmented")
      return { ...bound, kind, options: parseOptionList(widget.options, tag) };
    if (kind === "stepper") {
      const { step } = widget;
      if (typeof step !== "number" || !Number.isFinite(step) || step <= 0)
        throw new Error("Stepper step must be a positive number");
      return { ...bound, kind, step };
    }
    if (isPackedKind(kind)) throw new Error(`Invalid widget binding on ${name}`);
    if (kind !== "trend") return { ...bound, kind, ...drawnCardProps(kind, widget) } as Widget;
    const minutes = trendMinutes.find((m) => m === widget.minutes);
    if (!minutes) throw new Error(`Trend window must be ${trendMinutes.join(", ")} minutes`);
    return { ...bound, kind, minutes };
  }).map((parsed, index) => {
    // The parts any widget may have and most leave out.
    const item = (raw.widgets as Record<string, unknown>[])[index];
    const binds = "binds" in item ? parseBinds(item.binds, catalog, parsed.kind) : {};
    const behavior = "behavior" in item ? parseBehavior(item.behavior, catalog, parsed) : {};
    return {
      ...parsed,
      ...(Object.keys(binds).length ? { binds } : {}),
      ...(Object.keys(behavior).length ? { behavior } : {}),
    };
  });
  return { layers, widgets };
}
