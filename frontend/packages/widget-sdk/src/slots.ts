import type { Bind } from "@uptimehmi/model/binds.ts";
import type { Tag, Value, Values } from "@uptimehmi/model/tags.ts";

export type SlotBind = "number" | "boolean" | "writable" | "any";
/** One extra tag the engineer can pick for a widget, besides its main one. */
export type Slot = { title: string; bind: SlotBind };
export type Slots = Record<string, Slot>;

type SlotValue<B extends SlotBind> = B extends "number"
  ? number
  : B extends "boolean"
    ? boolean
    : Value;

export type SlotReading<B extends SlotBind = SlotBind> = {
  /** The tag the engineer picked, or undefined when none is bound. */
  tag?: Tag;
  /** Undefined when there is no trustworthy reading of the right type. */
  value?: SlotValue<B>;
  /** Missing when the tag is read-only or this person may not write now. */
  write?: (value: SlotValue<B>) => Promise<void>;
};
export type ReadingsOf<S extends Slots> = { [K in keyof S]: SlotReading<S[K]["bind"]> };

/** Whether a tag may be picked for a slot. */
export const slotAccepts = (slot: Slot, tag: Tag): boolean =>
  slot.bind === "any" || (slot.bind === "writable" ? tag.writable : tag.type === slot.bind);

/** Slots are saved as the widget's ordinary tag bindings, which the server already checks and tracks. */
export function readSlots<S extends Slots>(
  slots: S,
  binds: Record<string, Bind> | undefined,
  catalog: readonly Tag[],
  values: Values,
  write?: (tag: string, value: Value) => Promise<void>,
): ReadingsOf<S> {
  const read = (key: string, slot: Slot): SlotReading => {
    const bind = binds?.[key];
    const tag = bind?.from === "tag" ? catalog.find((item) => item.id === bind.tag) : undefined;
    if (!tag || !slotAccepts(slot, tag)) return {};
    const value = values[tag.id];
    return {
      tag,
      ...(typeof value === tag.type && { value }),
      ...(write && tag.writable && { write: (next: Value) => write(tag.id, next) }),
    };
  };
  return Object.fromEntries(
    Object.entries(slots).map(([key, slot]) => [key, read(key, slot)]),
  ) as ReadingsOf<S>;
}
