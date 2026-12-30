import {
  acceptsTag,
  defaultButton,
  defaultSize,
  grid,
  type Kind,
  type Page,
  type PlainKind,
  type PluginWidget,
  type Widget,
} from "@uptimehmi/model/screens.ts";
import { cardOf, defaultProps, isPackedKind } from "@uptimehmi/model/widgetCards.ts";
import { pluginSize, withPluginDefaults, type PluginManifest } from "../plugins/customWidgets.ts";
import type { Source } from "@uptimehmi/model/opc.ts";
import { tags, type Tag } from "@uptimehmi/model/tags.ts";
import { newId } from "@uptimehmi/model/newId.ts";
import { overlaps, placeAt } from "./boxes.ts";
import { newStyle } from "./variants.ts";
import { snap } from "./arrange.ts";

/** New widgets with the fields their kind starts with, placed where there is room. */

// First grid position, reading left to right and top to bottom, clear of every other widget.
export function freeSpot(page: Page, w: number, h: number): { x: number; y: number } {
  for (let y = 20; y + h <= page.height; y += grid) {
    for (let x = 20; x + w <= page.width; x += grid) {
      const box = { x: x - 10, y: y - 10, w: w + 20, h: h + 20 };
      if (!page.widgets.some((other) => overlaps(box, other))) return { x, y };
    }
  }
  return { x: 20, y: 20 };
}

export function createWidget(
  kind: Kind,
  source: Source,
  page: Page,
  layer: string,
  at?: { x: number; y: number },
): Widget {
  if (kind === "component") throw new Error("Place component instances with createInstance");
  const [width, height] = defaultSize[kind];
  const spot = at ? { x: snap(at.x), y: snap(at.y) } : freeSpot(page, width, height);
  const box = placeAt(page, { ...spot, w: width, h: height }, at);
  const style = newStyle(kind);
  const packed = cardOf(kind);
  if (packed?.packed) {
    const props = defaultProps(packed);
    if (packed.bind === "none" || packed.bind === "optional") {
      return {
        id: newId(),
        label: packed.title,
        tag: "",
        kind,
        layer,
        ...box,
        style,
        props,
      } as Widget;
    }
    const mapped = source.tags.filter((t) => acceptsTag(kind, t));
    const candidates = mapped.length ? mapped : tags.filter((t) => acceptsTag(kind, t));
    const tag = candidates.find((t) => !page.widgets.some((w) => w.tag === t.id)) ?? candidates[0];
    return {
      id: newId(),
      label: packed.title,
      tag: tag?.id ?? "",
      kind,
      layer,
      ...box,
      style,
      props,
    } as Widget;
  }
  if (kind === "diagram") {
    return {
      id: newId(),
      label: "Process diagram",
      tag: "",
      kind,
      layer,
      ...box,
      style,
      items: [],
      pipes: [],
    };
  }
  if (kind === "pipe") {
    const mid = Math.round(box.h / 2);
    return {
      id: newId(),
      label: "Pipe",
      tag: "",
      kind,
      layer,
      ...box,
      style,
      points: [
        [10, mid],
        [box.w - 10, mid],
      ],
      stroke: 8,
      color: "",
      reverse: false,
    };
  }
  if (kind === "label" || kind === "rect") {
    return {
      id: newId(),
      label: kind === "label" ? "Text" : "Area",
      tag: "",
      kind,
      layer,
      ...box,
      style,
    };
  }
  if (kind === "nav") {
    return {
      id: newId(),
      label: "Go to page",
      tag: "",
      kind,
      layer,
      ...box,
      style,
      target: "",
      mode: "page",
    };
  }
  const tagless = { id: newId(), tag: "", layer, ...box, style };
  if (kind === "embed") return { ...tagless, label: "Embedded page", kind, target: "" };
  if (kind === "separator")
    return { ...tagless, label: "Separator", kind, orientation: "horizontal" };
  if (kind === "image") return { ...tagless, label: "Image", kind, src: "", fit: "contain" };
  if (kind === "clock") return { ...tagless, label: "Clock", kind, format: "24h" };
  if (kind === "alarmlist") return { ...tagless, label: "Active alarms", kind, maxRows: 8 };
  if (kind === "table") return { ...tagless, label: "Tag values", kind, columns: [] };
  if (kind === "barchart") return { ...tagless, label: "Bar chart", kind, bars: [], max: 0 };
  if (kind === "svg")
    return { ...tagless, label: "Drawing", kind, markup: "", fit: "contain", bindings: [] };
  if (kind === "camera")
    return { ...tagless, label: "Camera", kind, url: "", fit: "contain", refreshMs: 0 };
  if (kind === "custom") return { ...tagless, label: "Custom widget", kind, plugin: "", props: {} };
  const { widgets } = page;
  const mapped = source.tags.filter((t) => acceptsTag(kind, t));
  const candidates =
    mapped.length && widgets.every((w) => w.tag === "" || source.tags.some((t) => t.id === w.tag))
      ? mapped
      : [...tags.filter((t) => acceptsTag(kind, t)), ...mapped];
  const tag = candidates.find((t) => !widgets.some((w) => w.tag === t.id)) ?? candidates[0];
  // No compatible tag: keep the widget so the inspector can show the binding as unavailable.
  if (kind === "recipe") return { ...tagless, label: "Preset", kind, confirm: true };
  const card = cardOf(kind);
  if (card && !card.packed && (card.bind === "none" || card.bind === "optional")) {
    return {
      ...tagless,
      label: card.title,
      kind,
      ...defaultProps(card),
      tag: card.bind === "optional" ? (tag?.id ?? "") : "",
    } as Widget;
  }
  const base = { id: newId(), label: tag?.label ?? kind, tag: tag?.id ?? "", layer, ...box, style };
  if (isPackedKind(kind)) throw new Error("Place a packed widget from its card");
  const widget = boundWidget(base, kind, tag);
  return card && !card.packed && card.fields.length
    ? ({ ...widget, ...defaultProps(card) } as Widget)
    : widget;
}

/** Place an installed SDK widget as its own palette item, already bound to that plugin. */
export function createPluginWidget(
  manifest: PluginManifest,
  source: Source,
  page: Page,
  layer: string,
  at?: { x: number; y: number },
): PluginWidget {
  const [width, height] = pluginSize(manifest);
  const spot = at ? { x: snap(at.x), y: snap(at.y) } : freeSpot(page, width, height);
  const box = placeAt(page, { ...spot, w: width, h: height }, at);
  const bind = manifest.bind ?? "optional";
  const fits = (tag: Tag) =>
    bind === "writable"
      ? tag.writable
      : bind === "number" || bind === "boolean"
        ? tag.type === bind
        : true;
  const plc = source.tags.filter(fits);
  // Like the built-in widgets, one that needs a tag starts on a simulator tag until a PLC is mapped.
  const mapped = plc.length || bind === "optional" ? plc : tags.filter(fits);
  const tag =
    bind === "none"
      ? undefined
      : (mapped.find((item) => !page.widgets.some((w) => w.tag === item.id)) ?? mapped[0]);
  return {
    id: newId(),
    label: manifest.title,
    tag: tag?.id ?? "",
    kind: manifest.id,
    layer,
    ...box,
    style: newStyle("custom"),
    plugin: manifest.id,
    props: withPluginDefaults({}, manifest),
  };
}

export type BoundKind = PlainKind | "trend" | "button" | "dropdown" | "segmented" | "stepper";

// A tag-bound widget of `kind` with the extra fields that kind starts with.
export function boundWidget(base: Omit<Widget, "kind">, kind: BoundKind, tag?: Tag): Widget {
  if (kind === "button") return { ...base, kind, ...defaultButton };
  if (kind === "trend") return { ...base, kind, minutes: 5 };
  if (kind === "stepper") return { ...base, kind, step: 1 };
  if (kind === "dropdown" || kind === "segmented") {
    const options =
      tag?.type === "number"
        ? [
            { value: tag.min, label: String(tag.min) },
            { value: tag.max, label: String(tag.max) },
          ]
        : [
            { value: 0, label: "Off" },
            { value: 1, label: "On" },
          ];
    return { ...base, kind, options };
  }
  return { ...base, kind };
}
