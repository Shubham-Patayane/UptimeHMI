import { isModbus } from "@uptimehmi/model/modbus.ts";
import type { UaStatus } from "@uptimehmi/model/opc.ts";
import type { Sample } from "@uptimehmi/model/records.ts";
import type { Qualities, Tag, Value } from "@uptimehmi/model/tags.ts";
import { series } from "../trends/history.ts";

export type TrendFeed = {
  history: Sample[];
  at: number;
  online: boolean;
  status: UaStatus;
  quality?: Qualities;
};

// Compare against station time, never the operator device's clock.
const staleAfter = 3000;

export function trendReading(
  tag: Tag,
  value: Value | undefined,
  { at, online, status, quality }: TrendFeed,
) {
  if (!online) return "Station disconnected";
  if ("node" in tag && !isModbus(tag)) {
    if (status.state === "retrying" && status.message === "Read overdue") return "Stale reading";
    if (status.state !== "online") return "OPC UA disconnected";
    if (status.lastRead !== null && at - status.lastRead > staleAfter) return "Stale reading";
    if (status.lastRead === null || status.faults[tag.id]) return "Missing reading";
  }
  const mark = quality?.[tag.id];
  if (mark && (!mark.good || mark.stale)) return mark.stale ? "Stale reading" : "Missing reading";
  return typeof value === "number" && Number.isFinite(value) ? value : "Missing reading";
}

export function trendWindow(history: Sample[], tag: Tag, at: number, minutes: number) {
  const start = at - minutes * 60000;
  const samples = history.filter((row) => row.at >= start && row.at <= at);
  // Empty bounds keep the full time scale, even across outages. Never extend a
  // reading to "now" or substitute a simulator tag for an absent mapping.
  if (samples[0]?.at !== start) samples.unshift({ at: start, values: {} });
  if (samples.at(-1)?.at !== at) samples.push({ at, values: {} });
  const data = series(samples, tag);
  const last = samples[data.points.findLastIndex((value) => value !== null)]?.at;
  return { samples, data, last, stale: last !== undefined && at - last > staleAfter };
}
