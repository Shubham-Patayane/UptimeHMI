import type { Tag } from "./tags.ts";

export const alarmLimit = 64;
export const maxDelayMs = 3_600_000;
export const severities = ["info", "warning", "critical"] as const;
export type Severity = (typeof severities)[number];
export type Level = "hihi" | "high" | "low" | "lolo";
/** Delays and `notify` are omitted at their defaults (0 and false), so older projects round-trip unchanged. */
export type AlarmRule = {
  id: string;
  label: string;
  enabled: boolean;
  severity: Severity;
  tag: string;
  onDelayMs?: number;
  offDelayMs?: number;
  notify?: boolean;
} & ({ kind: Level; threshold: number; hysteresis: number } | { kind: "state"; state: boolean });

export const isHigh = (kind: Level) => kind === "high" || kind === "hihi";
export const levels = ["hihi", "high", "low", "lolo"] as const;

export const tankAlarms: AlarmRule[] = [
  {
    id: "tank-high",
    label: "High tank level",
    tag: "level",
    enabled: true,
    severity: "warning",
    kind: "high",
    threshold: 85,
    hysteresis: 5,
  },
  {
    id: "tank-low",
    label: "Low tank level",
    tag: "level",
    enabled: true,
    severity: "warning",
    kind: "low",
    threshold: 20,
    hysteresis: 5,
  },
];

export function resetPoint(rule: Exclude<AlarmRule, { kind: "state" }>) {
  return isHigh(rule.kind) ? rule.threshold - rule.hysteresis : rule.threshold + rule.hysteresis;
}

function options(rule: AlarmRule) {
  const out: Pick<AlarmRule, "onDelayMs" | "offDelayMs" | "notify"> = {};
  for (const key of ["onDelayMs", "offDelayMs"] as const) {
    const value = rule[key];
    if (value === undefined) continue;
    if (!Number.isSafeInteger(value) || value < 0 || value > maxDelayMs) {
      throw new Error(`Alarm delays must be whole milliseconds from 0 to ${maxDelayMs}`);
    }
    if (value) out[key] = value;
  }
  if (rule.notify !== undefined && typeof rule.notify !== "boolean")
    throw new Error("Invalid alarm notify flag");
  if (rule.notify) out.notify = true;
  return out;
}

export function parseAlarms(input: AlarmRule[], signals: Tag[]): AlarmRule[] {
  if (!Array.isArray(input) || input.length > alarmLimit)
    throw new Error(`Use up to ${alarmLimit} alarm rules`);
  const ids = new Set<string>();
  return input.map((rule): AlarmRule => {
    if (
      !rule ||
      typeof rule.id !== "string" ||
      !/^[\w-]{1,48}$/.test(rule.id) ||
      ids.has(rule.id)
    ) {
      throw new Error("Alarm rules need unique, valid IDs");
    }
    const { id, label, enabled, severity, tag, kind } = rule;
    ids.add(id);
    if (typeof label !== "string" || !label.trim() || label.length > 48 || /\p{Cc}/u.test(label)) {
      throw new Error("Alarm labels must contain 1–48 printable characters");
    }
    if (typeof enabled !== "boolean" || !severities.includes(severity)) {
      throw new Error("Invalid alarm enable flag or severity");
    }
    const signal = signals.find((t) => t.id === tag);
    if (!signal)
      throw new Error(`Missing signal for alarm “${label}”. Rebind or remove the alarm first.`);
    const base = { id, label: label.trim(), enabled, severity, tag, kind };
    const fields = [
      ...(kind === "state" ? ["state"] : ["threshold", "hysteresis"]),
      "onDelayMs",
      "offDelayMs",
      "notify",
    ];
    if (Object.keys(rule).some((key) => !Object.hasOwn(base, key) && !fields.includes(key))) {
      throw new Error("Unexpected alarm field. Only monitoring conditions are supported.");
    }
    if (kind === "state") {
      if (signal.type !== "boolean" || typeof rule.state !== "boolean")
        throw new Error("State alarms require a boolean signal and state");
      return { ...base, kind, state: rule.state, ...options(rule) };
    }
    if (!levels.includes(kind) || signal.type !== "number")
      throw new Error("Choose HiHi, high, low or LoLo for a numeric signal");
    const { threshold, hysteresis } = rule;
    if (!Number.isFinite(threshold) || !Number.isFinite(hysteresis) || hysteresis < 0) {
      throw new Error("Enter a finite threshold and non-negative hysteresis");
    }
    const reset = resetPoint(rule);
    if (
      !Number.isFinite(reset) ||
      (hysteresis > 0 && reset === threshold) ||
      Math.min(threshold, reset) < signal.min ||
      Math.max(threshold, reset) > signal.max
    ) {
      throw new Error(
        `Threshold and reset must be distinct for nonzero hysteresis and within ${signal.min}–${signal.max} ${signal.unit}`,
      );
    }
    return { ...base, kind, threshold, hysteresis, ...options(rule) };
  });
}

/** Shelve durations in minutes; null shelves until an operator unshelves. */
export const shelveMinutes = [15, 60, 480, null] as const;
export type ShelveMinutes = (typeof shelveMinutes)[number];

export function parseShelve(minutes: unknown, reason: unknown) {
  if (!shelveMinutes.includes(minutes as ShelveMinutes))
    throw new Error("Shelve for 15 min, 1 h, 8 h or until unshelved");
  if (
    typeof reason !== "string" ||
    !reason.trim() ||
    reason.length > 120 ||
    /\p{Cc}/u.test(reason)
  ) {
    throw new Error("Enter a shelve reason of 1–120 printable characters");
  }
  return { minutes: minutes as ShelveMinutes, reason: reason.trim() };
}

// An absent or invalid reading is never evidence of a return to normal.
export function alarmCondition(rule: AlarmRule, value: unknown) {
  if (!rule.enabled) return "disabled";
  if (rule.kind === "state") {
    if (typeof value !== "boolean") return "unavailable";
    return value === rule.state ? "raise" : "clear";
  }
  if (typeof value !== "number" || !Number.isFinite(value)) return "unavailable";
  const high = isHigh(rule.kind);
  if (high ? value >= rule.threshold : value <= rule.threshold) return "raise";
  if (high ? value <= resetPoint(rule) : value >= resetPoint(rule)) return "clear";
  return "hold";
}
