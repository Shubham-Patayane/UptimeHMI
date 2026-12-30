import { useId } from "react";
import type { Sample } from "@uptimehmi/model/records.ts";
import type { Tag } from "@uptimehmi/model/tags.ts";
import { time } from "@uptimehmi/model/time.ts";
import { series } from "./history.ts";
import { tracePath } from "./trendMath.ts";
import "./trend.css";

/** One tag as a line: a small sparkline, or a chart with its scale and times. */
export function Trace({
  samples,
  tag,
  data = series(samples, tag),
  compact = false,
}: {
  samples: Sample[];
  tag: Tag;
  data?: ReturnType<typeof series>;
  compact?: boolean;
}) {
  const fill = useId();
  if (samples.length < 2) return compact ? null : <p className="empty">Waiting for samples…</p>;
  const { points, values } = data;
  if (!values.length)
    return compact ? null : <p className="empty">No valid readings for this tag in this window.</p>;
  const first = samples[0].at;
  const last = samples.at(-1)!.at;
  const high = Math.max(...values);
  const low = Math.min(...values);
  const pad = Math.max((high - low) * 0.15, tag.max - tag.min <= 10 ? 0.05 : 0.5);
  const top = high + pad;
  const bottom = low - pad;
  const path = tracePath(samples, points, top, bottom);
  const graph = (
    <svg viewBox="0 0 1000 180" preserveAspectRatio="none" aria-hidden="true">
      <defs>
        <linearGradient id={fill} x2="0" y2="1">
          <stop stopColor="currentColor" stopOpacity=".2" />
          <stop offset="1" stopColor="currentColor" stopOpacity=".01" />
        </linearGradient>
      </defs>
      {values.length === samples.length && !path.slice(1).includes("M") && (
        <path d={`${path} V180 H0 Z`} fill={`url(#${fill})`} />
      )}
      <path
        d={path}
        stroke="currentColor"
        fill="none"
        strokeLinecap="round"
        vectorEffect="non-scaling-stroke"
        strokeWidth={compact ? 1.6 : 2}
      />
    </svg>
  );
  if (compact) return <div className="spark">{graph}</div>;
  return (
    <div className="trace">
      <div className="ticks">
        {[top, (top + bottom) / 2, bottom].map((x) => (
          <span key={x}>{x.toFixed(2)}</span>
        ))}
      </div>
      <div className="plot">{graph}</div>
      <div className="times">
        {[0, 0.25, 0.5, 0.75, 1].map((t) => (
          <span key={t}>{time(first + t * (last - first))}</span>
        ))}
      </div>
    </div>
  );
}
