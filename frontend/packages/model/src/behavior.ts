/** What a widget does besides showing its tag: when it is shown, who may use it, what a click opens, and a remark. */

import { fields, isRecord, pageTarget, text } from "./layout/check.ts";
import { clickActions, limits } from "./layoutSchema.ts";
import { acceptsTag, isPluginKind } from "./model.ts";
import { writeRoleChoices } from "./opc.ts";
import type { Tag } from "./tags.ts";

export type ClickAction = (typeof clickActions)[number];
/** Every part is left out while it is not used, so a widget without any has no `behavior`. */
export type WidgetBehavior = {
  /** Shown to operators only while this on/off tag has this state. */
  showWhile?: { tag: string; on: boolean };
  /** Ask the operator before a value is written. */
  confirm?: boolean;
  /** Roles that may use the control on the screen; left out for everyone who may write. */
  roles?: (typeof writeRoleChoices)[number][];
  /** Narrower limits than the tag's own. */
  min?: number;
  max?: number;
  /** What a click opens; `trend` shows the widget's own tag and has no target. */
  click?: { action: ClickAction; target: string };
  /** A remark for engineers; operators never see it. */
  note?: string;
};

const keys = ["showWhile", "confirm", "roles", "min", "max", "click", "note"] as const;

const anyTag = { id: "", label: "", unit: "", min: 0, max: 1 };

/** A control writes: it takes no tag that is read-only. */
export function isControl(kind: string): boolean {
  if (kind === "recipe" || kind === "button") return true;
  return (["number", "boolean"] as const).some(
    (type) =>
      acceptsTag(kind, { ...anyTag, type, writable: true }) &&
      !acceptsTag(kind, { ...anyTag, type, writable: false }),
  );
}

/** Widgets that may write a value: the controls, and project widgets, which decide for themselves. */
export const mayWrite = (kind: string) => isControl(kind) || isPluginKind(kind);

const clickless = ["nav", "embed", "alarmlist"];

/** Widgets that do nothing on a click themselves, so a click may open something. */
export const takesClick = (kind: string) => !clickless.includes(kind) && !mayWrite(kind);

type Held = { kind: string; tag: string; action?: unknown };

export function parseBehavior(raw: unknown, catalog: readonly Tag[], widget: Held): WidgetBehavior {
  if (!isRecord(raw) || Object.keys(raw).some((key) => !keys.some((known) => known === key)))
    throw new Error("Invalid widget behavior");
  const out: WidgetBehavior = {};
  if (raw.showWhile !== undefined) {
    const { tag, on } = fields(raw.showWhile, ["tag", "on"]);
    const known = catalog.find((t) => t.id === tag && t.type === "boolean");
    if (!known || typeof on !== "boolean") throw new Error("Visibility needs an on/off tag");
    out.showWhile = { tag: known.id, on };
  }
  if (raw.confirm !== undefined) {
    if (typeof raw.confirm !== "boolean") throw new Error("Ask before writing is on or off");
    if (raw.confirm && widget.kind === "button" && widget.action === "momentary")
      throw new Error("A momentary button cannot ask before writing");
    if (raw.confirm) out.confirm = true;
  }
  if (raw.roles !== undefined) {
    const { roles } = raw;
    const known = writeRoleChoices.filter((role) => Array.isArray(roles) && roles.includes(role));
    if (!Array.isArray(roles) || !roles.length || known.length !== roles.length)
      throw new Error("Access roles must be operator, engineer or admin, each once");
    out.roles = known;
  }
  for (const key of ["min", "max"] as const) {
    const value = raw[key];
    if (value === undefined) continue;
    if (typeof value !== "number" || !Number.isFinite(value))
      throw new Error("An allowed range takes numbers");
    out[key] = value;
  }
  if (out.min !== undefined && out.max !== undefined && out.min >= out.max)
    throw new Error("The allowed minimum must be below the maximum");
  if (raw.click !== undefined) {
    const click = fields(raw.click, ["action", "target"]);
    const action = clickActions.find((a) => a === click.action);
    if (!action) throw new Error(`A click opens one of: ${clickActions.join(", ")}`);
    if (action === "trend" && !catalog.some((t) => t.id === widget.tag && t.type === "number"))
      throw new Error("A click can only show the trend of a number");
    const target = pageTarget(click.target, "Click target must be a page id or empty");
    out.click = { action, target: action === "trend" ? "" : target };
  }
  if (raw.note !== undefined) out.note = text(raw.note, "Note", limits.note);
  return out;
}
