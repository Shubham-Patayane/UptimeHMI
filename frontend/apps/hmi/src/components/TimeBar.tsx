import { clock } from "@uptimehmi/model/time.ts";
import type { Tone } from "./tones.ts";
import "./tones.css";
import "./timeBar.css";

/** The stretch of time a bar stands for. */
export type TimeRange = { from: number; to: number };
export type TimePart = TimeRange & { tone: Tone; label: string };

const place = (at: number, { from, to }: TimeRange) =>
  `${((Math.min(to, Math.max(from, at)) - from) / (to - from)) * 100}%`;

/** What happened over a stretch of time, as one bar. Time without a part stays empty. */
export function TimeBar({
  range,
  parts,
  label,
}: {
  range: TimeRange;
  parts: TimePart[];
  /** The bar in words, for screen readers. */
  label: string;
}) {
  const visible = parts.filter((part) => part.to > range.from && part.from < range.to);
  return (
    <div className="time-bar" role="img" aria-label={label}>
      {visible.map((part) => (
        <span
          key={part.from}
          data-tone={part.tone}
          title={`${part.label}, ${clock(part.from)} to ${clock(part.to)}`}
          style={{
            left: place(part.from, range),
            right: `calc(100% - ${place(part.to, range)})`,
          }}
        />
      ))}
    </div>
  );
}

/** The times above a column of TimeBars, in `steps` equal steps. The last one is now. */
export function TimeScale({ range, steps = 6 }: { range: TimeRange; steps?: number }) {
  const step = (range.to - range.from) / steps;
  return (
    <span className="time-scale">
      {Array.from({ length: steps }, (_, i) => (
        <span key={i} style={{ left: `${(i / steps) * 100}%` }}>
          {clock(range.from + i * step)}
        </span>
      ))}
      <b>Now</b>
    </span>
  );
}

/** Says what the colours of the bars mean. */
export function ToneLegend({ items }: { items: { tone: Tone; label: string }[] }) {
  return (
    <ul className="tone-legend">
      {items.map(({ tone, label }) => (
        <li key={tone} data-tone={tone}>
          {label}
        </li>
      ))}
    </ul>
  );
}
