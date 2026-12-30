import type { AnyWidget, Slots } from "@uptimehmi/widget-sdk";
import type { CustomProp, imageFits, SvgBinding } from "@uptimehmi/model/screens.ts";
import type { Tag, Value, Values } from "@uptimehmi/model/tags.ts";

export const svgFits: Record<(typeof imageFits)[number], string> = {
  contain: "xMidYMid meet",
  cover: "xMidYMid slice",
  fill: "none",
};

export function newSvgBinding(ids: readonly string[], tag: string): SvgBinding {
  return {
    selector: ids.length ? `#${ids[0]}` : "",
    prop: "fill",
    tag,
    onColor: "#22c55e",
    offColor: "#94a3b8",
    min: 0,
    max: 100,
  };
}

const channels = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

function blend(from: string, to: string, share: number): string {
  const a = channels(from);
  const b = channels(to);
  return `#${a
    .map((c, i) =>
      Math.round(c + (b[i] - c) * share)
        .toString(16)
        .padStart(2, "0"),
    )
    .join("")}`;
}

function shown(value: number, unit: string): string {
  const text = String(Number(value.toFixed(2)));
  return unit ? `${text} ${unit}` : text;
}

// What one binding does to its element for the current value; null leaves the element as drawn.
// On/off tags count as 0 or 1 of the range. Rotate turns between min and max degrees; visible shows the element while
// a numeric value is inside min–max.
export function svgOutput(binding: SvgBinding, value: Value | undefined, unit = ""): string | null {
  if (typeof value !== "boolean" && (typeof value !== "number" || !Number.isFinite(value)))
    return null;
  const { prop, min, max, onColor, offColor } = binding;
  const share =
    typeof value === "boolean"
      ? Number(value)
      : Math.min(1, Math.max(0, (value - min) / (max - min)));
  switch (prop) {
    case "fill":
    case "stroke": {
      if (typeof value === "number" && onColor && offColor) return blend(offColor, onColor, share);
      return (share >= 0.5 ? onColor : offColor) || null;
    }
    case "opacity":
      return String(Number(share.toFixed(3)));
    case "rotate":
      return `rotate(${Number((min + share * (max - min)).toFixed(2))}deg)`;
    case "visible":
      return (typeof value === "boolean" ? value : value >= min && value <= max)
        ? "visible"
        : "hidden";
    case "text":
      return typeof value === "boolean" ? (value ? "On" : "Off") : shown(value, unit);
  }
}

// Snapshot cameras get a changing query parameter so neither the browser nor a proxy serves a stale frame.
export function cameraSrc(url: string, stamp: number): string {
  if (!url || !stamp) return url;
  const [path, hash = ""] = url.split("#", 2);
  return `${path}${path.includes("?") ? "&" : "?"}_sb=${stamp}${hash && `#${hash}`}`;
}

export type PluginProp = {
  key: string;
  label: string;
  type: "string" | "number" | "boolean";
  default: CustomProp;
};
export type PluginField = {
  key: string;
  title: string;
  hold: "text" | "number" | "flag" | "choice";
  fallback: CustomProp;
  bindable?: boolean;
  choices?: string[];
  min?: number;
  max?: number;
};
export type PluginManifest = {
  id: string;
  title: string;
  description: string;
  entry: string;
  defaultSize: [number, number];
  props: PluginProp[];
  size?: [number, number];
  bind?: "none" | "number" | "boolean" | "writable" | "any" | "optional";
  fields?: PluginField[];
  /** True when the manifest declared `fields` rather than legacy `props`. */
  sdk?: boolean;
  /** Tags the plugin reads besides the widget's bound tag. Omit only when the plugin must keep reading any tag. */
  tags?: string[];
  /** Set only on widgets built with the SDK, never on installed ones. */
  native?: Pick<AnyWidget, "icon" | "category"> & { slots: Slots };
};

/** The Add widget heading a plugin is listed under. */
export const pluginCategory = (manifest: PluginManifest): string =>
  manifest.native?.category ?? "Custom";

/** Widgets built with the SDK join the ones installed on the station; the built-in copy of an id wins. */
export function mergeWidgets(
  installed: readonly PluginManifest[],
  native: readonly AnyWidget[],
): PluginManifest[] {
  const own = native.map(
    ({
      id,
      title,
      description,
      size,
      bind,
      fields,
      tags,
      icon,
      category,
      slots,
    }): PluginManifest => ({
      id,
      title,
      description,
      entry: "",
      defaultSize: [size[0], size[1]],
      bind: bind ?? "optional",
      props: [],
      fields: Object.entries(fields).map(([key, field]) => ({
        ...field,
        key,
        ...("choices" in field && { choices: [...field.choices] }),
      })) as PluginField[],
      sdk: true,
      tags: [...(tags ?? [])],
      native: { icon, category, slots: slots ?? {} },
    }),
  );
  const ids = new Set(own.map((widget) => widget.id));
  return [...own, ...installed.filter((plugin) => !ids.has(plugin.id))];
}

export function pluginSize(manifest: PluginManifest): [number, number] {
  return manifest.size ?? manifest.defaultSize;
}

export function pluginFields(manifest: PluginManifest): PluginField[] {
  if (manifest.fields?.length) return manifest.fields;
  return manifest.props.map((prop) => ({
    key: prop.key,
    title: prop.label,
    hold: prop.type === "boolean" ? "flag" : prop.type === "number" ? "number" : "text",
    fallback: prop.default,
  }));
}

export function pluginBindableKeys(manifest: PluginManifest | undefined): string[] {
  const keys = ["label"];
  if (!manifest) return keys;
  for (const field of pluginFields(manifest)) if (field.bindable) keys.push(field.key);
  return keys;
}

export function isSdkManifest(manifest: PluginManifest | undefined): boolean {
  return manifest?.sdk === true;
}

// Props a manifest declares start at their defaults; values the engineer already set are kept.
export function withPluginDefaults(
  props: Record<string, CustomProp>,
  manifest: PluginManifest,
): Record<string, CustomProp> {
  return {
    ...Object.fromEntries(pluginFields(manifest).map((field) => [field.key, field.fallback])),
    ...props,
  };
}

export type WriteRequest = { id: number; tag: string; value: Value };

// A plugin may ask to write any writable tag with a value of that tag's type; anything else is ignored.
export function writeRequest(data: unknown, catalog: readonly Tag[]): WriteRequest | null {
  if (!data || typeof data !== "object") return null;
  const { type, id, tag, value } = data as Record<string, unknown>;
  if (type !== "uptime_hmi:write" || typeof id !== "number" || typeof tag !== "string") return null;
  const target = catalog.find((t) => t.id === tag);
  if (!target?.writable) return null;
  const fits =
    target.type === "boolean"
      ? typeof value === "boolean"
      : typeof value === "number" && Number.isFinite(value);
  return fits ? { id, tag, value: value as Value } : null;
}

export type PluginState = {
  tag: Pick<Tag, "id" | "label" | "unit" | "type" | "min" | "max" | "writable"> | null;
  value: Value | null;
  values: Values;
  props: Record<string, CustomProp>;
  label: string;
  theme: Record<string, string>;
};

export function pluginState(
  label: string,
  props: Record<string, CustomProp>,
  tag: Tag | undefined,
  values: Values,
  theme: Record<string, string>,
): PluginState {
  const meta = tag && {
    id: tag.id,
    label: tag.label,
    unit: tag.unit,
    type: tag.type,
    min: tag.min,
    max: tag.max,
    writable: tag.writable,
  };
  return {
    tag: meta ?? null,
    value: tag ? (values[tag.id] ?? null) : null,
    values,
    props,
    label,
    theme,
  };
}
