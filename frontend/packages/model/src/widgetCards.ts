/** How a card field is stored and shown in the inspector. */
export type FieldHold = "text" | "number" | "flag" | "choice" | "page";

export type CardField = {
  key: string;
  title: string;
  hold: FieldHold;
  fallback?: string | number | boolean;
  choices?: readonly (string | number)[];
  when?: { key: string; oneOf: readonly (string | number | boolean)[] };
  min?: number;
  max?: number;
  whole?: boolean;
  /** When true, `{from:'tag'}`, `{from:'expr'}` and `{from:'role'}` may fill this field at runtime. */
  bindable?: boolean;
};

export type CardBind = "none" | "number" | "boolean" | "writable" | "any" | "optional";
export type CardGroup =
  "P&ID" | "Schematic" | "Instruments" | "Controls" | "Charts" | "Custom" | "Components";
export const packedFaces = ["chip", "readout", "lamp", "bar", "button"] as const;
export type PackedFace = (typeof packedFaces)[number];

/** An UptimeHMI widget card: kind, palette title, default size, tag rule and inspector fields. */
export type WidgetCard = {
  kind: string;
  title: string;
  size: readonly [number, number];
  bind: CardBind;
  group: CardGroup;
  description: string;
  fields: readonly CardField[];
  /** Converted built-in kinds keep their fields on the widget. New simple kinds put extras in `props`. */
  packed: boolean;
  /** Packed cards name the face that draws them. */
  face?: PackedFace;
};

import catalog from "../../../../contracts/widget-cards.json" with { type: "json" };
import { catalogKinds, packedCatalogKinds } from "./widget-kinds.ts";

const holds: readonly FieldHold[] = ["text", "number", "flag", "choice", "page"];
const binds: readonly CardBind[] = ["none", "number", "boolean", "writable", "any", "optional"];
const groups: readonly CardGroup[] = [
  "P&ID",
  "Schematic",
  "Instruments",
  "Controls",
  "Charts",
  "Custom",
  "Components",
];
const kindId = /^[a-z][a-z0-9]{0,31}$/;

function asCard(raw: unknown, seen: Set<string>): WidgetCard {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw new Error("Invalid widget card");
  const item = raw as Record<string, unknown>;
  const kind = item.kind;
  if (typeof kind !== "string" || !kindId.test(kind) || seen.has(kind))
    throw new Error("Invalid widget card kind");
  seen.add(kind);
  if (typeof item.title !== "string" || !item.title) throw new Error(`Invalid ${kind} title`);
  if (
    !Array.isArray(item.size) ||
    item.size.length !== 2 ||
    item.size.some((n) => typeof n !== "number")
  ) {
    throw new Error(`Invalid ${kind} size`);
  }
  if (!binds.includes(item.bind as CardBind)) throw new Error(`Invalid ${kind} bind`);
  if (!groups.includes(item.group as CardGroup)) throw new Error(`Invalid ${kind} group`);
  if (typeof item.description !== "string") throw new Error(`Invalid ${kind} description`);
  if (!Array.isArray(item.fields)) throw new Error(`Invalid ${kind} fields`);
  const packed = item.packed === true;
  const face = item.face;
  if (packed && !packedFaces.includes(face as PackedFace))
    throw new Error(`Packed ${kind} needs a face`);
  if (!packed && face != null) throw new Error(`${kind} is not packed`);
  const fields = item.fields.map((field) => {
    if (!field || typeof field !== "object" || Array.isArray(field))
      throw new Error(`Invalid ${kind} field`);
    const row = field as Record<string, unknown>;
    if (
      typeof row.key !== "string" ||
      typeof row.title !== "string" ||
      !holds.includes(row.hold as FieldHold)
    ) {
      throw new Error(`Invalid ${kind} field`);
    }
    return row as CardField;
  });
  return {
    kind,
    title: item.title,
    size: [item.size[0] as number, item.size[1] as number],
    bind: item.bind as CardBind,
    group: item.group as CardGroup,
    description: item.description,
    fields,
    packed,
    ...(packed ? { face: face as PackedFace } : {}),
  };
}

if (!Array.isArray(catalog) || catalog.length < 1) throw new Error("Widget card catalog is empty");

const seenKinds = new Set<string>();

/** Built-in cards. Edit `contracts/widget-cards.json`; TypeScript and Python both load that file. */
export const widgetCards: readonly WidgetCard[] = catalog.map((item) => asCard(item, seenKinds));

// JSON imports widen `kind` to string. `widget-kinds.ts` is generated from the catalog so the Widget union stays exact.
export type CardKind = (typeof catalogKinds)[number];
export type PackedKind = (typeof packedCatalogKinds)[number];
export { catalogKinds, packedCatalogKinds };

const cards = new Map<string, WidgetCard>(widgetCards.map((item) => [item.kind, item]));

export function cardOf(kind: string): WidgetCard | undefined {
  return cards.get(kind);
}

export function cardKinds(): CardKind[] {
  return widgetCards.map((card) => card.kind as CardKind);
}

export function cardKeys(kind: string): string[] {
  const item = cardOf(kind);
  if (!item) return [];
  return item.packed ? ["props"] : item.fields.map((field) => field.key);
}

export function isPackedKind(kind: string): kind is PackedKind {
  return cardOf(kind)?.packed === true;
}

export function packedFace(kind: string): PackedFace | undefined {
  const item = cardOf(kind);
  return item?.packed ? item.face : undefined;
}

export function bindableKeys(kind: string): string[] {
  const item = cardOf(kind);
  const keys = ["label"];
  if (!item || kind === "custom") return keys;
  for (const field of item.fields) if (field.bindable) keys.push(field.key);
  return keys;
}

export type CardValue = string | number | boolean;

export function shownFields(item: WidgetCard, values: Record<string, unknown>): CardField[] {
  return item.fields.filter(
    (field) => !field.when || field.when.oneOf.includes(values[field.when.key] as string),
  );
}

export function defaultProps(item: WidgetCard): Record<string, CardValue> {
  return Object.fromEntries(
    item.fields.map((field) => [
      field.key,
      field.fallback ?? (field.hold === "flag" ? false : field.hold === "number" ? 0 : ""),
    ]),
  );
}

const pageId = /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}$/;

export function parseCardProps(raw: unknown, item: WidgetCard): Record<string, CardValue> {
  if (!raw || typeof raw !== "object" || Array.isArray(raw))
    throw new Error(`Invalid ${item.title} props`);
  const input = raw as Record<string, unknown>;
  const allowed = new Set(item.fields.map((field) => field.key));
  if (Object.keys(input).some((key) => !allowed.has(key)))
    throw new Error(`Unexpected ${item.title} field`);
  const props: Record<string, CardValue> = {};
  for (const field of item.fields) {
    const value = Object.hasOwn(input, field.key) ? input[field.key] : field.fallback;
    if (field.hold === "text" || field.hold === "page") {
      if (typeof value !== "string" || value.length > 64 || /\p{Cc}/u.test(value)) {
        throw new Error(`${field.title} must be a short text`);
      }
      if (field.hold === "page" && value !== "" && !pageId.test(value))
        throw new Error(`${field.title} must be a page id or empty`);
      props[field.key] = value;
    } else if (field.hold === "number") {
      if (typeof value !== "number" || !Number.isFinite(value))
        throw new Error(`${field.title} must be a finite number`);
      if (field.whole && !Number.isInteger(value))
        throw new Error(`${field.title} must be a whole number`);
      if (field.min != null && value < field.min)
        throw new Error(`${field.title} must be at least ${field.min}`);
      if (field.max != null && value > field.max)
        throw new Error(`${field.title} must be at most ${field.max}`);
      props[field.key] = value;
    } else if (field.hold === "flag") {
      if (typeof value !== "boolean") throw new Error(`${field.title} must be true or false`);
      props[field.key] = value;
    } else {
      if (
        (typeof value !== "string" && typeof value !== "number") ||
        !field.choices?.includes(value)
      ) {
        throw new Error(`${field.title} must be ${field.choices?.join(", ")}`);
      }
      props[field.key] = value;
    }
  }
  return props;
}

export function cardAccepts(kind: string, tag: { type: string; writable: boolean }): boolean {
  const item = cardOf(kind);
  if (!item || item.bind === "none") return false;
  if (item.bind === "any" || item.bind === "optional") return true;
  if (item.bind === "writable") return tag.writable;
  return tag.type === item.bind;
}
