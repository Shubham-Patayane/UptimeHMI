/** UptimeHMI property bindings: a widget field may come from a tag, an expression, or the signed-in role. */

import { evaluateExpression } from "./expressions.ts";
import type { Role } from "./protocol.ts";
import type { Values } from "./tags.ts";
import { isPluginKind } from "./model.ts";
import { bindableKeys, cardOf, type CardField, type CardValue } from "./widgetCards.ts";

export const bindRoles = ["viewer", "operator", "engineer", "admin"] as const;
export type Bind =
  | { from: "tag"; tag: string }
  | { from: "expr"; expr: string }
  | { from: "role"; role: (typeof bindRoles)[number] };
export type WidgetBinds = Record<string, Bind>;

const KEY = /^[a-zA-Z][a-zA-Z0-9]{0,31}$/;
const LIMIT = 8;

export function parseBinds(
  raw: unknown,
  catalog: readonly { id: string }[],
  kind?: string,
): WidgetBinds {
  if (raw == null) return {};
  if (!raw || typeof raw !== "object" || Array.isArray(raw))
    throw new Error("Invalid property bindings");
  const entries = Object.entries(raw as Record<string, unknown>);
  if (entries.length > LIMIT) throw new Error(`Use up to ${LIMIT} property bindings`);
  const allowed = kind && !isPluginKind(kind) ? new Set(bindableKeys(kind)) : null;
  const binds: WidgetBinds = {};
  for (const [key, value] of entries) {
    if (!KEY.test(key) || !value || typeof value !== "object" || Array.isArray(value)) {
      throw new Error("Invalid property binding");
    }
    if (allowed && !allowed.has(key)) throw new Error("That property cannot take a binding");
    const item = value as Record<string, unknown>;
    if (item.from === "tag") {
      if (
        typeof item.tag !== "string" ||
        !catalog.some((tag) => tag.id === item.tag) ||
        Object.keys(item).length !== 2
      ) {
        throw new Error("A tag binding needs a known tag");
      }
      binds[key] = { from: "tag", tag: item.tag };
    } else if (item.from === "expr") {
      if (
        typeof item.expr !== "string" ||
        !item.expr.trim() ||
        item.expr.length > 200 ||
        Object.keys(item).length !== 2
      ) {
        throw new Error("An expression binding needs a short expression");
      }
      binds[key] = { from: "expr", expr: item.expr };
    } else if (item.from === "role") {
      if (
        !bindRoles.includes(item.role as (typeof bindRoles)[number]) ||
        Object.keys(item).length !== 2
      ) {
        throw new Error("A role binding needs viewer, operator, engineer or admin");
      }
      binds[key] = { from: "role", role: item.role as (typeof bindRoles)[number] };
    } else {
      throw new Error("A binding comes from tag, expr or role");
    }
  }
  return binds;
}

function heldOf(bind: Bind, values: Values, role: Role | undefined): unknown {
  if (bind.from === "tag") return values[bind.tag];
  if (bind.from === "expr") return evaluateExpression(bind.expr, values);
  return role === bind.role;
}

function coerce(field: CardField, held: unknown): CardValue | undefined {
  if (field.hold === "text" || field.hold === "page") {
    if (typeof held === "string" || typeof held === "number" || typeof held === "boolean")
      return String(held).slice(0, 64);
    return undefined;
  }
  if (field.hold === "number") {
    if (typeof held === "number" && Number.isFinite(held)) return held;
    if (typeof held === "boolean") return held ? 1 : 0;
    if (typeof held === "string" && held.trim() && Number.isFinite(Number(held)))
      return Number(held);
    return undefined;
  }
  if (field.hold === "flag") {
    if (typeof held === "boolean") return held;
    if (typeof held === "number") return held !== 0;
    return undefined;
  }
  return (typeof held === "string" || typeof held === "number") && field.choices?.includes(held)
    ? held
    : undefined;
}

export function applyBinds<
  T extends {
    kind?: string;
    label: string;
    binds?: WidgetBinds;
    props?: Record<string, CardValue>;
  },
>(widget: T, values: Values, role: Role | undefined): T {
  if (!widget.binds || !Object.keys(widget.binds).length) return widget;
  const card = widget.kind ? cardOf(widget.kind) : undefined;
  const next = { ...widget } as T & Record<string, unknown>;
  if ((card?.packed || (widget.kind && isPluginKind(widget.kind))) && widget.props)
    next.props = { ...widget.props };
  for (const [key, bind] of Object.entries(widget.binds)) {
    const held = heldOf(bind, values, role);
    if (held === undefined || held === null) continue;
    if (
      key === "label" &&
      (typeof held === "string" || typeof held === "number" || typeof held === "boolean")
    ) {
      next.label = String(held).slice(0, 48);
      continue;
    }
    if (widget.kind && isPluginKind(widget.kind) && next.props) {
      if (typeof held === "string" || typeof held === "number" || typeof held === "boolean")
        next.props[key] = held;
      continue;
    }
    const field = card?.fields.find((item) => item.key === key && item.bindable);
    if (!field) continue;
    const value = coerce(field, held);
    if (value === undefined) continue;
    if (card?.packed && next.props) next.props[key] = value;
    else Object.assign(next, { [key]: value });
  }
  return next;
}
