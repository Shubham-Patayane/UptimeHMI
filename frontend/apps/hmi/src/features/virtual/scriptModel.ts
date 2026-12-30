import type { Tag, Value } from "@uptimehmi/model/tags.ts";
import type { Action, Trigger } from "@uptimehmi/model/virtual.ts";

export const triggerKinds: Record<Trigger["kind"], string> = {
  change: "Tag changes",
  rising: "Becomes true",
  falling: "Becomes false",
  interval: "Every N seconds",
  schedule: "Daily at",
};
export const actionKinds: Record<Action["kind"], string> = {
  write: "Write",
  delay: "Delay",
  log: "Log",
  if: "If",
};

export function describe(trigger: Trigger) {
  switch (trigger.kind) {
    case "change":
      return `When ${trigger.tag} changes`;
    case "rising":
      return `When ${trigger.expression} becomes true`;
    case "falling":
      return `When ${trigger.expression} becomes false`;
    case "interval":
      return `Every ${trigger.seconds} s`;
    case "schedule":
      return `Daily at ${trigger.time}`;
  }
}

export function newTrigger(kind: Trigger["kind"], signals: Tag[]): Trigger {
  switch (kind) {
    case "change":
      return { kind, tag: signals[0]?.id ?? "" };
    case "rising":
    case "falling":
      return { kind, expression: "level > 80" };
    case "interval":
      return { kind, seconds: 60 };
    case "schedule":
      return { kind, time: "06:00" };
  }
}

export function newAction(kind: Action["kind"], writable: Tag[]): Action {
  switch (kind) {
    case "write":
      return { kind, tag: writable[0]?.id ?? "", expression: "0" };
    case "delay":
      return { kind, ms: 1000 };
    case "log":
      return { kind, message: "Script step" };
    case "if":
      return { kind, expression: "pump", do: [], else: [] };
  }
}

export const count = (actions: Action[]): number =>
  actions.reduce((n, a) => n + 1 + (a.kind === "if" ? count(a.do) + count(a.else) : 0), 0);

/** A live value with its unit, in words when there is none. */
export function format(value: Value | undefined, unit = "") {
  if (value === undefined) return "Unavailable";
  if (typeof value === "boolean") return value ? "On" : "Off";
  return `${value}${unit && ` ${unit}`}`;
}
