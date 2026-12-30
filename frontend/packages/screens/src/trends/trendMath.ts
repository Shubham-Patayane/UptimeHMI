import type { Sample } from "@uptimehmi/model/records.ts";
import type { Tag } from "@uptimehmi/model/tags.ts";
import { sampleGap, series } from "./history.ts";

export type Span = { from: number; to: number };
export type Range = { top: number; bottom: number };
export type Points = (number | null)[];
export type Pen = { tag: Tag; points: Points };

export const penLimit = 8;
export const minSpan = 5000;

// First index where a monotonic test turns true; `length` when it never does.
export function firstIndex(length: number, test: (i: number) => boolean) {
  let low = 0;
  let high = length;
  while (low < high) {
    const mid = (low + high) >> 1;
    if (test(mid)) high = mid;
    else low = mid + 1;
  }
  return low;
}

// Keeps a view inside the recorded bounds, never narrower than `least`, preserving its centre.
export function clampSpan(span: Span, bounds: Span, least = minSpan): Span {
  const full = bounds.to - bounds.from;
  if (full <= least) return { ...bounds };
  const width = Math.min(full, Math.max(least, span.to - span.from));
  const centre = (span.from + span.to) / 2;
  const from = Math.min(Math.max(centre - width / 2, bounds.from), bounds.to - width);
  return { from, to: from + width };
}

export function covers(span: Span, bounds: Span) {
  return span.from <= bounds.from && span.to >= bounds.to;
}

export function timeAt(span: Span, fraction: number) {
  return span.from + Math.min(1, Math.max(0, fraction)) * (span.to - span.from);
}

// Scales the view by `factor` (< 1 zooms in) while the time under the cursor stays put.
export function zoomAround(
  span: Span,
  bounds: Span,
  at: number,
  factor: number,
  least = minSpan,
): Span {
  const width = span.to - span.from;
  const ratio = width > 0 ? (at - span.from) / width : 0.5;
  const next = Math.min(bounds.to - bounds.from, Math.max(least, width * factor));
  const from = at - ratio * next;
  return clampSpan({ from, to: from + next }, bounds, least);
}

// Shifts the view by a fraction of its own width; negative moves back in time.
export function panSpan(span: Span, bounds: Span, fraction: number, least = minSpan): Span {
  const shift = (span.to - span.from) * fraction;
  return clampSpan({ from: span.from + shift, to: span.to + shift }, bounds, least);
}

export function dragSpan(start: number, end: number, bounds: Span, least = minSpan): Span {
  return clampSpan({ from: Math.min(start, end), to: Math.max(start, end) }, bounds, least);
}

// Samples inside the view plus one either side, so lines run to the chart edges.
export function sliceSamples(samples: Sample[], span: Span) {
  const first = firstIndex(samples.length, (i) => samples[i].at >= span.from);
  const after = firstIndex(samples.length, (i) => samples[i].at > span.to);
  return samples.slice(Math.max(0, first - 1), after + 1);
}

export function penSeries(samples: Sample[], tags: Tag[], span: Span) {
  const visible = sliceSamples(samples, span);
  return {
    times: visible.map((s) => s.at),
    pens: tags.map((tag): Pen => ({ tag, points: series(visible, tag).points })),
  };
}

// Linear between two contiguous readings; otherwise the closer reading within one sample gap.
export function valueAt(times: number[], points: Points, at: number) {
  const b = firstIndex(times.length, (j) => times[j] >= at);
  const a = b - 1;
  const before = a >= 0 ? points[a] : null;
  const after = b < times.length ? points[b] : null;
  if (before !== null && after !== null && times[b] - times[a] <= sampleGap) {
    return before + ((after - before) * (at - times[a])) / (times[b] - times[a]);
  }
  const early = before === null ? Infinity : at - times[a];
  const late = after === null ? Infinity : times[b] - at;
  if (Math.min(early, late) > sampleGap) return null;
  return early <= late ? before : after;
}

export function latest(points: Points) {
  return points.findLast((v) => v !== null) ?? null;
}

// Expresses readings as a percentage of the tag's configured display range.
export function normalise(points: Points, tag: Tag): Points {
  const width = tag.max - tag.min;
  return points.map((v) => (v === null || !(width > 0) ? v : (100 * (v - tag.min)) / width));
}

export function yRange(all: Points[], pad = 0.1): Range | null {
  let low = Infinity;
  let high = -Infinity;
  for (const points of all) {
    for (const v of points) {
      if (v === null || !Number.isFinite(v)) continue;
      low = Math.min(low, v);
      high = Math.max(high, v);
    }
  }
  if (low > high) return null;
  const margin = high > low ? (high - low) * pad : Math.max(Math.abs(high) * 0.05, 0.5);
  return { top: high + margin, bottom: low - margin };
}

export function ticks({ top, bottom }: Range, count = 5) {
  return Array.from({ length: count }, (_, i) => top - ((top - bottom) * i) / (count - 1));
}

export function xFraction(span: Span, at: number) {
  const width = span.to - span.from;
  return width > 0 ? (at - span.from) / width : 0;
}

export function yFraction({ top, bottom }: Range, value: number) {
  return top > bottom ? (top - value) / (top - bottom) : 0.5;
}

export function penPath(
  times: number[],
  points: Points,
  span: Span,
  range: Range,
  width = 1000,
  height = 180,
) {
  return points
    .map((value, i) => {
      if (value === null) return "";
      const gap = !i || points[i - 1] === null || times[i] - times[i - 1] > sampleGap;
      const x = width * xFraction(span, times[i]);
      const y = height * yFraction(range, value);
      // A zero-length stroke with a round cap keeps isolated readings visible.
      return `${gap ? "M" : "L"}${x.toFixed(1)},${y.toFixed(1)}${gap ? "l0,0" : ""}`;
    })
    .join("");
}

// Lowest colour slot not already taken, or -1 once every slot is in use.
export function nextSlot(used: number[]) {
  for (let slot = 0; slot < penLimit; slot++) if (!used.includes(slot)) return slot;
  return -1;
}

export function formatValue(value: number) {
  return value.toFixed(Math.abs(value) >= 100 ? 1 : 2);
}

/** The line of all samples, over the time from the first to the last. */
export function tracePath(samples: Sample[], points: Points, top: number, bottom: number) {
  const from = samples[0].at;
  const to = Math.max(from + 1, samples.at(-1)!.at);
  return penPath(
    samples.map((sample) => sample.at),
    points,
    { from, to },
    { top, bottom },
  );
}
