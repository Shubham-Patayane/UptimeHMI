// Virtual (calculated) tags and event scripts. backend/uptime_hmi/virtual_tags.py is the Python twin.
import {
  evaluateParsed,
  parseExpression,
  type Expression,
  type ExpressionValues,
} from "./expressions.ts";
import type { Tag, Values } from "./tags.ts";

export const virtualLimits = {
  tags: 64,
  scripts: 32,
  actions: 16,
  depth: 3,
  expression: 300,
  message: 120,
  delay: 60_000,
  interval: 86_400,
  decimals: 6,
};

export type VirtualTag = {
  id: string;
  label: string;
  unit: string;
  type: "number" | "boolean";
  min: number;
  max: number;
  expression: string;
  decimals?: number;
};

export type Trigger =
  | { kind: "change"; tag: string }
  | { kind: "rising" | "falling"; expression: string }
  | { kind: "interval"; seconds: number }
  | { kind: "schedule"; time: string };

export type Action =
  | { kind: "write"; tag: string; expression: string }
  | { kind: "delay"; ms: number }
  | { kind: "log"; message: string }
  | { kind: "if"; expression: string; do: Action[]; else: Action[] };

/** `condition` is an optional expression ('' for none) checked each time the trigger fires. */
export type EventScript = {
  id: string;
  name: string;
  enabled: boolean;
  trigger: Trigger;
  condition: string;
  actions: Action[];
};

/** Per-script state reported by GET /api/scripts. */
export type ScriptStatus = {
  id: string;
  running: boolean;
  runs: number;
  lastRun: number | null;
  result: "ok" | "failed" | "skipped" | "cancelled" | null;
  message: string;
  nextRun: number | null;
};

/** Virtual tag IDs are plain identifiers, so expressions can name them without braces. */
export const isVirtual = (tag: { id: string }) => tag.id.startsWith("calc_");

const printable = (value: unknown, max: number, min = 1): value is string =>
  typeof value === "string" &&
  value.trim().length >= min &&
  value.length <= max &&
  !/\p{Cc}/u.test(value);

function expression(value: unknown, known: (id: string) => boolean, subject: string): Expression {
  if (
    typeof value !== "string" ||
    value.length > virtualLimits.expression ||
    /\p{Cc}/u.test(value)
  ) {
    throw new Error(
      `${subject}: use an expression of up to ${virtualLimits.expression} printable characters`,
    );
  }
  let parsed: Expression;
  try {
    parsed = parseExpression(value);
  } catch (error) {
    throw new Error(`${subject}: ${(error as Error).message}`);
  }
  const unknown = parsed.refs.find((ref) => !known(ref));
  if (unknown !== undefined) throw new Error(`${subject}: unknown tag ${unknown}`);
  return parsed;
}

/** Virtual tags may read catalog `signals` and each other, never in a cycle. */
export function parseVirtualTags(input: VirtualTag[], signals: Tag[]): VirtualTag[] {
  if (!Array.isArray(input) || input.length > virtualLimits.tags) {
    throw new Error(`Use up to ${virtualLimits.tags} virtual tags`);
  }
  const taken = new Set(signals.map((s) => s.id));
  const ids = new Set<string>();
  for (const tag of input) {
    if (
      !tag ||
      typeof tag.id !== "string" ||
      !/^calc_[A-Za-z0-9_]{1,39}$/.test(tag.id) ||
      taken.has(tag.id) ||
      ids.has(tag.id)
    ) {
      throw new Error("Virtual tags need unique IDs of the form calc_name");
    }
    ids.add(tag.id);
  }
  const known = (id: string) => taken.has(id) || ids.has(id);
  const parsed = input.map((tag): VirtualTag => {
    const { id, label, unit, type } = tag;
    if (
      !printable(label, 48) ||
      typeof unit !== "string" ||
      unit.length > 16 ||
      /\p{Cc}/u.test(unit)
    ) {
      throw new Error(`${id}: invalid label or unit`);
    }
    if (type !== "number" && type !== "boolean") throw new Error(`${id}: choose number or boolean`);
    let { min, max } = tag;
    if (type === "boolean") {
      min = 0;
      max = 1;
    } else if (
      !Number.isFinite(min) ||
      !Number.isFinite(max) ||
      min >= max ||
      !Number.isFinite(max - min)
    ) {
      throw new Error(`${id}: enter a valid display range: minimum below maximum`);
    }
    expression(tag.expression, known, id);
    const result: VirtualTag = {
      id,
      label: label.trim(),
      unit: unit.trim(),
      type,
      min,
      max,
      expression: tag.expression,
    };
    if (tag.decimals !== undefined) {
      const { decimals } = tag;
      if (
        type !== "number" ||
        !Number.isInteger(decimals) ||
        decimals < 0 ||
        decimals > virtualLimits.decimals
      ) {
        throw new Error(
          `${id}: decimals must be a whole number from 0 to ${virtualLimits.decimals} on a numeric tag`,
        );
      }
      result.decimals = decimals;
    }
    return result;
  });
  virtualOrder(parsed);
  return parsed;
}

/** IDs in an order where every virtual tag follows the virtual tags it reads. Throws on a cycle. */
function virtualOrder(list: VirtualTag[]): string[] {
  const byId = new Map(list.map((tag) => [tag.id, tag]));
  const state = new Map<string, "visiting" | "done">();
  const order: string[] = [];
  const visit = (id: string, path: string[]) => {
    if (state.get(id) === "done") return;
    if (state.get(id) === "visiting") {
      const loop = [...path.slice(path.indexOf(id)), id];
      throw new Error(`Virtual tags read each other in a cycle: ${loop.join(" → ")}`);
    }
    state.set(id, "visiting");
    const tag = byId.get(id)!;
    for (const ref of cachedParse(tag.expression).refs)
      if (byId.has(ref)) visit(ref, [...path, id]);
    state.set(id, "done");
    order.push(id);
  };
  for (const tag of list) visit(tag.id, []);
  return order;
}

const parsedCache = new Map<string, Expression>();
function cachedParse(src: string): Expression {
  let parsed = parsedCache.get(src);
  if (!parsed) {
    if (parsedCache.size > 1000) parsedCache.clear();
    parsed = parseExpression(src);
    parsedCache.set(src, parsed);
  }
  return parsed;
}

/** Rounds half up, as the station does, so a preview matches the published value. */
export function roundTo(value: number, decimals: number) {
  const scale = 10 ** decimals;
  return Math.floor(value * scale + 0.5) / scale;
}

/** One virtual tag's value from `values`, or undefined when an input is missing or the result has the wrong type. */
export function virtualValue(
  tag: VirtualTag,
  values: ExpressionValues,
): number | boolean | undefined {
  let parsed: Expression;
  try {
    parsed = cachedParse(tag.expression);
  } catch {
    return undefined;
  }
  const result = evaluateParsed(parsed, values);
  if (tag.type === "boolean") return typeof result === "boolean" ? result : undefined;
  if (typeof result !== "number" || !Number.isFinite(result)) return undefined;
  const rounded = tag.decimals === undefined ? result : roundTo(result, tag.decimals);
  return Number.isFinite(rounded) ? rounded : undefined;
}

/** Values of every available virtual tag of a parsed list. An unavailable tag is absent, never 0. */
export function evaluateVirtual(list: VirtualTag[], values: Values): Values {
  const scope: ExpressionValues = { ...values };
  const result: Values = {};
  const byId = new Map(list.map((tag) => [tag.id, tag]));
  for (const tag of list) delete scope[tag.id];
  for (const id of virtualOrder(list)) {
    const value = virtualValue(byId.get(id)!, scope);
    if (value !== undefined) scope[id] = result[id] = value;
  }
  return result;
}

/** The read-only catalog entries of virtual tags. */
export function virtualSignals(list: VirtualTag[]): Tag[] {
  return list.map(({ id, label, unit, type, min, max, decimals }) => ({
    id,
    label,
    unit,
    type,
    min,
    max,
    writable: false,
    ...(decimals === undefined ? {} : { decimals }),
  }));
}

function trigger(
  input: Trigger,
  signals: Tag[],
  known: (id: string) => boolean,
  subject: string,
): Trigger {
  switch (input?.kind) {
    case "change":
      if (!signals.some((s) => s.id === input.tag))
        throw new Error(`${subject}: choose a tag to watch`);
      return { kind: input.kind, tag: input.tag };
    case "rising":
    case "falling":
      expression(input.expression, known, `${subject} trigger`);
      return { kind: input.kind, expression: input.expression };
    case "interval":
      if (
        !Number.isInteger(input.seconds) ||
        input.seconds < 1 ||
        input.seconds > virtualLimits.interval
      ) {
        throw new Error(`${subject}: repeat every 1 to ${virtualLimits.interval} whole seconds`);
      }
      return { kind: input.kind, seconds: input.seconds };
    case "schedule":
      if (typeof input.time !== "string" || !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(input.time)) {
        throw new Error(`${subject}: enter a daily time as HH:MM`);
      }
      return { kind: input.kind, time: input.time };
    default:
      throw new Error(`${subject}: unknown trigger`);
  }
}

/** Script names, IDs and limits are checked here; a write's target must be writable. Values are checked when it runs. */
export function parseScripts(input: EventScript[], signals: Tag[]): EventScript[] {
  if (!Array.isArray(input) || input.length > virtualLimits.scripts) {
    throw new Error(`Use up to ${virtualLimits.scripts} scripts`);
  }
  const known = (id: string) => signals.some((s) => s.id === id);
  const ids = new Set<string>();
  const names = new Set<string>();
  return input.map((script): EventScript => {
    if (
      !script ||
      typeof script.id !== "string" ||
      !/^[\w-]{1,48}$/.test(script.id) ||
      ids.has(script.id)
    ) {
      throw new Error("Scripts need unique, valid IDs");
    }
    ids.add(script.id);
    if (!printable(script.name, 48))
      throw new Error("Script names must contain 1–48 printable characters");
    const name = script.name.trim();
    if (names.has(name.toLowerCase())) throw new Error("Script names must be unique");
    names.add(name.toLowerCase());
    if (typeof script.enabled !== "boolean") throw new Error(`${name}: invalid enable flag`);
    const when = trigger(script.trigger, signals, known, name);
    const condition = script.condition === undefined ? "" : script.condition;
    if (condition !== "") expression(condition, known, `${name} condition`);
    let count = 0;
    const actions = (list: Action[], depth: number): Action[] => {
      if (!Array.isArray(list)) throw new Error(`${name}: invalid action list`);
      return list.map((action): Action => {
        if (++count > virtualLimits.actions)
          throw new Error(`${name}: use up to ${virtualLimits.actions} actions`);
        switch (action?.kind) {
          case "write": {
            const target = signals.find((s) => s.id === action.tag);
            if (!target?.writable) throw new Error(`${name}: write to a writable tag`);
            expression(action.expression, known, `${name} write`);
            return { kind: action.kind, tag: action.tag, expression: action.expression };
          }
          case "delay":
            if (!Number.isInteger(action.ms) || action.ms < 1 || action.ms > virtualLimits.delay) {
              throw new Error(`${name}: delay 1 to ${virtualLimits.delay} whole milliseconds`);
            }
            return { kind: action.kind, ms: action.ms };
          case "log":
            if (!printable(action.message, virtualLimits.message)) {
              throw new Error(
                `${name}: log messages need 1–${virtualLimits.message} printable characters`,
              );
            }
            return { kind: action.kind, message: action.message.trim() };
          case "if":
            if (depth >= virtualLimits.depth)
              throw new Error(`${name}: nest conditions up to ${virtualLimits.depth} levels`);
            expression(action.expression, known, `${name} if`);
            return {
              kind: action.kind,
              expression: action.expression,
              do: actions(action.do, depth + 1),
              else: actions(action.else, depth + 1),
            };
          default:
            throw new Error(`${name}: unknown action`);
        }
      });
    };
    const parsed = actions(script.actions, 0);
    if (!parsed.length) throw new Error(`${name}: add at least one action`);
    return {
      id: script.id,
      name,
      enabled: script.enabled,
      trigger: when,
      condition,
      actions: parsed,
    };
  });
}
