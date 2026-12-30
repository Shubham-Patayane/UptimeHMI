import { mayWrite } from "@uptimehmi/model/behavior.ts";
import type { Role } from "@uptimehmi/model/protocol.ts";
import type { Widget } from "@uptimehmi/model/screens.ts";
import type { Tag, Value, Values } from "@uptimehmi/model/tags.ts";
import type { Write } from "../widgets/instrumentScope.ts";

/** Like a layer: without a reading of its tag, a widget that depends on one stays hidden. */
export function showsWidget({ behavior }: Widget, values: Values): boolean {
  const rule = behavior?.showWhile;
  return !rule || values[rule.tag] === rule.on;
}

/** Why this role may not use the control, or "" when it may. */
export function accessLock({ kind, behavior }: Widget, role: Role | undefined): string {
  const roles = behavior?.roles;
  if (!roles || !mayWrite(kind) || roles.some((allowed) => allowed === role)) return "";
  return `Only for ${roles.join(" and ")}`;
}

/** The tag with the widget's own limits, where they are narrower. */
export function withRange<T extends Tag>(tag: T, { kind, behavior }: Widget): T {
  if (tag.type !== "number" || !mayWrite(kind)) return tag;
  const min = Math.max(tag.min, behavior?.min ?? tag.min);
  const max = Math.min(tag.max, behavior?.max ?? tag.max);
  return min < max ? { ...tag, min, max } : tag;
}

/** Puts a question to the operator; false when they decline. */
export type Confirm = (question: string) => Promise<boolean>;

type Guard = {
  widget: Widget;
  /** Every tag the widget may write. */
  tags: readonly Tag[];
  confirm?: Confirm;
};

/** Refuses values outside the widget's limits, and asks first when the widget says so. */
export function guardWrite(write: Write, { widget, tags, confirm }: Guard): Write {
  const { behavior } = widget;
  if (!behavior) return write;
  const { min = -Infinity, max = Infinity } = behavior;
  return async (id: string, value: Value) => {
    const tag = tags.find((item) => item.id === id);
    if (id === widget.tag && typeof value === "number" && (value < min || value > max))
      throw new Error("The value is outside the range this control allows");
    if (behavior.confirm) {
      // The exact number, not the rounded one that the widget shows.
      const shown =
        typeof value === "boolean" ? (value ? "On" : "Off") : `${value} ${tag?.unit ?? ""}`.trim();
      const asked = await confirm?.(`Set ${tag?.label ?? id} to ${shown}?`);
      if (!asked) throw new Error("Nothing was written");
    }
    await write(id, value);
  };
}
