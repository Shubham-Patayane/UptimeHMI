import type { ValueFormat } from "@uptimehmi/model/screens.ts";
import type { Tag, Value } from "@uptimehmi/model/tags.ts";

type Scale = Pick<Tag, "min" | "max" | "decimals"> & { format?: ValueFormat };

// A set `decimals` wins; otherwise whole numbers stay whole and the display span picks the precision.
export function decimalsFor(tag: Scale, value: number): number {
  if (tag.decimals !== undefined) return tag.decimals;
  if (Number.isInteger(value)) return 0;
  const span = Math.abs(tag.max - tag.min);
  return span >= 10 ? 1 : span >= 1 ? 2 : 3;
}

// Seconds as m:ss below an hour and h:mm from an hour up, e.g. 134 → 2:14 and 8040 → 2:14.
export function formatDuration(seconds: number): string {
  const whole = Math.floor(Math.abs(seconds));
  const [major, minor] =
    whole < 3600
      ? [Math.floor(whole / 60), whole % 60]
      : [Math.floor(whole / 3600), Math.floor(whole / 60) % 60];
  return `${seconds <= -1 ? "-" : ""}${major}:${String(minor).padStart(2, "0")}`;
}

export function formatValue(tag: Scale, value: Value | undefined): string {
  if (typeof value === "boolean") return value ? "On" : "Off";
  if (typeof value !== "number" || !Number.isFinite(value)) return "—";
  if (tag.format === "duration") return formatDuration(value);
  const text = value.toFixed(decimalsFor(tag, value));
  // Rounding a small negative to zero would otherwise read as "-0.0".
  return /^-0(?:\.0*)?$/.test(text) ? text.slice(1) : text;
}

// A widget's own decimals win over the tag's and its mapping's.
export function withDecimals<T extends Scale>(tag: T, decimals: number | undefined): T {
  return decimals === undefined ? tag : { ...tag, decimals };
}

// A duration reads as time, so the tag's own unit (seconds) is dropped beside it.
export function withFormat<T extends Scale & { unit: string }>(
  tag: T,
  format: ValueFormat | undefined,
): T {
  return format === "duration" ? { ...tag, format, unit: "" } : tag;
}
