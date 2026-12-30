import type { Sample } from "@uptimehmi/model/records.ts";
import type { Tag } from "@uptimehmi/model/tags.ts";

// Consecutive samples further apart than this are drawn as a break in the line.
export const sampleGap = 2600;

function reading(sample: Sample, tag: Tag) {
  const mark = sample.quality?.[tag.id];
  if (mark && (!mark.good || mark.stale)) return null;
  const value = sample.values[tag.id];
  if (typeof value !== tag.type || (typeof value === "number" && !Number.isFinite(value)))
    return null;
  return value;
}

export function series(samples: Sample[], tag: Tag) {
  const points = samples.map((s) => {
    const value = reading(s, tag);
    return value === null ? null : Number(value);
  });
  const values = points.filter((v) => v !== null);
  return { points, values };
}

export function samplesCsv(samples: Sample[], columns: Tag[]) {
  const header = columns.map((t) => {
    if (!("node" in t)) return t.id;
    const label = `${t.id} · ${t.label}${t.unit && ` (${t.unit})`} · ${t.node}`;
    return `"${label.replaceAll('"', '""')}"`;
  });
  const rows = samples.map((s) =>
    [new Date(s.at).toISOString(), ...columns.map((t) => reading(s, t))].join(","),
  );
  return [["timestamp", ...header].join(","), ...rows].join("\r\n");
}
