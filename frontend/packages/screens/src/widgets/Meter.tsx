import type { Kind } from "@uptimehmi/model/screens.ts";
import type { Tag } from "@uptimehmi/model/tags.ts";
import { formatValue } from "../layout/format.ts";
import { noSignal } from "./noSignal.tsx";

export function Meter({ kind, tag, value }: { kind: Kind; tag: Tag; value: number | undefined }) {
  const live = value !== undefined;
  const percent = !live
    ? 0
    : Math.min(100, Math.max(0, ((value - tag.min) / (tag.max - tag.min)) * 100));
  const reading = (
    <div className="sb-number">
      {live ? (
        <>
          {formatValue(tag, value)}
          <small>{tag.unit}</small>
        </>
      ) : (
        noSignal
      )}
    </div>
  );
  const scale = (
    <div className="sb-scale">
      <span>{tag.min}</span>
      <span>{tag.max}</span>
    </div>
  );

  if (kind === "gauge") {
    return (
      <div className="sb-dial" data-signal={live}>
        <svg viewBox="0 0 200 106" aria-hidden="true">
          <path
            d="M10 98 A90 90 0 0 1 190 98"
            fill="none"
            stroke="var(--line)"
            strokeWidth="12"
            strokeLinecap="round"
          />
          {percent > 0 && (
            <path
              d="M10 98 A90 90 0 0 1 190 98"
              fill="none"
              stroke="currentColor"
              strokeWidth="12"
              strokeLinecap="round"
              pathLength="100"
              strokeDasharray={`${percent} 100`}
            />
          )}
          {Array.from({ length: 11 }, (_, i) => (
            <line
              key={i}
              transform={`rotate(${i * 18} 100 98)`}
              x1="23"
              y1="98"
              x2={i % 5 ? 27 : 31}
              y2="98"
              stroke="var(--muted)"
            />
          ))}
        </svg>
        {reading}
        {scale}
      </div>
    );
  }
  if (kind === "tank") {
    return (
      <div className="sb-tank" data-signal={live}>
        <svg viewBox="0 0 80 120" aria-hidden="true">
          <g transform={`translate(0 ${120 - 1.2 * percent})`} fill="currentColor">
            <path d="M0 0 Q20 -7 40 0 T80 0 V128 H0 Z" opacity=".42" />
            <path d="M0 0 Q20 7 40 0 T80 0 V128 H0 Z" opacity=".78" />
          </g>
          {Array.from({ length: 9 }, (_, i) => (
            <line
              key={i}
              x1="0"
              x2={i % 2 ? 10 : 17}
              y1={12 * (i + 1)}
              y2={12 * (i + 1)}
              stroke="var(--text)"
              opacity=".5"
            />
          ))}
        </svg>
        <div>
          {reading}
          <div className="sb-range">
            {tag.min} – {tag.max} {tag.unit}
          </div>
        </div>
      </div>
    );
  }
  if (kind === "bar") {
    return (
      <div className="sb-bar" data-signal={live}>
        {reading}
        <svg viewBox="0 0 100 10" preserveAspectRatio="none" aria-hidden="true">
          <rect width={percent} height="10" fill="currentColor" />
        </svg>
        {scale}
      </div>
    );
  }
  return reading;
}
