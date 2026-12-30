import type { ComponentType } from "react";
import { limits } from "@uptimehmi/model/screens.ts";
import type { Tag, Value, Values } from "@uptimehmi/model/tags.ts";
import { catalogKinds } from "@uptimehmi/model/widget-kinds.ts";
import type { Fields, PropsOf } from "./fields.ts";
import type { ReadingsOf, Slot, Slots } from "./slots.ts";

export type Bind = "none" | "number" | "boolean" | "writable" | "any" | "optional";

export type FaceProps<F extends Fields = Fields, S extends Slots = Slots> = {
  label: string;
  /** The tag the engineer picked, or undefined when none is bound. */
  tag?: Tag;
  /** Undefined when there is no trustworthy reading. Show that; never show a made-up number. */
  value?: Value;
  /** Every live value the page has, for widgets that list extra `tags`. */
  values: Values;
  props: PropsOf<F>;
  /** One reading per slot. */
  slots: ReadingsOf<S>;
  /** Missing when this person may not write now. The server still checks every write and logs it. */
  write?: (tag: string, value: Value) => Promise<void>;
};

export type WidgetDefinition<F extends Fields = Fields, S extends Slots = Slots> = {
  /** Saved pages refer to this, so never change it after release. */
  id: string;
  title: string;
  description: string;
  /** Heading in Add widget: a built-in one such as `Instruments`, or a new name. Default `Custom`. */
  category?: string;
  /** Any component that takes `size`, such as a lucide-react icon. */
  icon?: ComponentType<{ size?: number }>;
  /** Starting width and height on the page, in pixels. */
  size: readonly [number, number];
  /** Which tags the engineer may pick. `optional` allows none. */
  bind?: Bind;
  fields: F;
  /** Extra tags the engineer picks one by one, for widgets that show more than one signal. */
  slots?: S;
  /** Fixed tag ids the widget reads besides the one it is bound to. */
  tags?: readonly string[];
  /** A plain React component. Hooks are allowed. */
  Face: ComponentType<FaceProps<F, S>>;
};

/** The erased form the registry and designer work with. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type AnyWidget = Omit<WidgetDefinition, "Face"> & { Face: ComponentType<any> };

const BIND_KEY = /^[a-zA-Z][a-zA-Z0-9]{0,31}$/;
const BIND_LIMIT = 8;
const ID = /^[a-z0-9][a-z0-9_-]{0,63}$/;

/** Describes one widget. The same limits hold on the server, so a page that saves here loads there. */
export function defineWidget<const F extends Fields, const S extends Slots = Record<never, Slot>>(
  definition: WidgetDefinition<F, S>,
): WidgetDefinition<F, S> {
  const { id, size, title, fields } = definition;
  if (!ID.test(id)) throw new Error(`Widget id "${id}" must be lower case, such as "acme-mixer".`);
  if (id === "custom" || (catalogKinds as readonly string[]).includes(id))
    throw new Error(`Widget id "${id}" is already a built-in widget.`);
  if (!title.trim() || title.length > limits.label)
    throw new Error(`${id}: the title must be 1 to ${limits.label} characters.`);
  if (size.some((side) => !Number.isInteger(side) || side < limits.minSize))
    throw new Error(`${id}: each side of size must be a whole number from ${limits.minSize}.`);
  if (Object.keys(fields).length > limits.customProps)
    throw new Error(`${id}: use up to ${limits.customProps} fields.`);
  // These are the server's rules for binding names, so a page that is refused there fails here first.
  const slots = Object.keys(definition.slots ?? {});
  const bindable = Object.keys(fields).filter((key) => fields[key].bindable);
  if (slots.length + bindable.length > BIND_LIMIT)
    throw new Error(`${id}: use up to ${BIND_LIMIT} slots and bindable fields together.`);
  for (const key of [...slots, ...bindable])
    if (!BIND_KEY.test(key) || key === "label")
      throw new Error(`${id}: "${key}" must be letters and digits only, and not "label".`);
  for (const key of slots)
    if (key in fields) throw new Error(`${id}: "${key}" is both a slot and a field.`);
  if (definition.category !== undefined && !/^\S.{0,23}$/.test(definition.category))
    throw new Error(`${id}: the category must be 1 to 24 characters.`);
  if (["All", "Components"].includes(definition.category ?? ""))
    throw new Error(`${id}: the category "${definition.category}" is reserved.`);
  return definition;
}
