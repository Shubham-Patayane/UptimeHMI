import { useEffect, useRef, useState, type CSSProperties, type PointerEvent } from "react";
import type { Sample } from "@uptimehmi/model/records.ts";
import type { Tag } from "@uptimehmi/model/tags.ts";
import { time } from "@uptimehmi/model/time.ts";
import {
  clampSpan,
  dragSpan,
  formatValue,
  normalise,
  penPath,
  penSeries,
  ticks,
  timeAt,
  valueAt,
  xFraction,
  yFraction,
  yRange,
  zoomAround,
  type Span,
} from "./trendMath.ts";
import { formatValue as formatReading } from "../layout/format.ts";

export type Pen = { tag: Tag; slot: number };
type Drag = { start: number; end: number; pan: Span | null; origin: number };

const percent = (fraction: number) => `${(fraction * 100).toFixed(3)}%`;
const unitOf = (tag: Tag) => (tag.unit ? ` ${tag.unit}` : "");
const precise = (at: number) =>
  new Date(at).toLocaleTimeString("en-GB", { hour12: false, fractionalSecondDigits: 1 });

export function PenChart({
  samples,
  pens,
  normal,
  span,
  bounds,
  onView,
}: {
  samples: Sample[];
  pens: Pen[];
  normal: boolean;
  span: Span;
  bounds: Span;
  onView: (next: Span) => void;
}) {
  const plot = useRef<HTMLDivElement>(null);
  const [hover, setHover] = useState<number | null>(null);
  const [drag, setDrag] = useState<Drag | null>(null);
  const { times, pens: data } = penSeries(
    samples,
    pens.map((p) => p.tag),
    span,
  );
  const scaled = data.map((d) => (normal ? normalise(d.points, d.tag) : d.points));
  const range = yRange(scaled);

  useEffect(() => {
    const el = plot.current;
    if (!el) return;
    // React registers wheel listeners as passive, so page scrolling could not be suppressed there.
    const wheel = (e: WheelEvent) => {
      if (!e.deltaY) return;
      e.preventDefault();
      const rect = el.getBoundingClientRect();
      onView(
        zoomAround(
          span,
          bounds,
          timeAt(span, (e.clientX - rect.left) / rect.width),
          e.deltaY > 0 ? 1.25 : 0.8,
        ),
      );
    };
    el.addEventListener("wheel", wheel, { passive: false });
    return () => el.removeEventListener("wheel", wheel);
  });

  if (samples.length < 2) return <p className="empty">Waiting for samples…</p>;
  if (!range)
    return <p className="empty">No valid readings for the selected tags in this window.</p>;

  function fraction(e: PointerEvent<HTMLDivElement>) {
    const rect = e.currentTarget.getBoundingClientRect();
    return (e.clientX - rect.left) / rect.width;
  }
  function down(e: PointerEvent<HTMLDivElement>) {
    if (e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const at = timeAt(span, fraction(e));
    setDrag({ start: at, end: at, pan: e.shiftKey ? span : null, origin: fraction(e) });
  }
  function move(e: PointerEvent<HTMLDivElement>) {
    const at = timeAt(span, fraction(e));
    setHover(Math.min(1, Math.max(0, fraction(e))));
    if (!drag) return;
    if (drag.pan) {
      const shift = (fraction(e) - drag.origin) * (drag.pan.to - drag.pan.from);
      onView(clampSpan({ from: drag.pan.from - shift, to: drag.pan.to - shift }, bounds));
    } else setDrag({ ...drag, end: at });
  }
  function up() {
    if (drag && !drag.pan && Math.abs(drag.end - drag.start) > (span.to - span.from) * 0.01) {
      onView(dragSpan(drag.start, drag.end, bounds));
    }
    setDrag(null);
  }

  const selecting = drag && !drag.pan && drag.end !== drag.start;
  const at = hover === null ? null : timeAt(span, hover);
  const readings =
    at === null
      ? []
      : pens.map((pen, i) => ({
          pen,
          value: valueAt(times, data[i].points, at),
          scaled: valueAt(times, scaled[i], at),
        }));
  return (
    <div className="trace pen-chart">
      <div className="ticks">
        {ticks(range).map((v, i) => (
          <span key={i}>{normal ? `${v.toFixed(0)}%` : formatValue(v)}</span>
        ))}
      </div>
      <div
        ref={plot}
        className="plot pen-plot"
        data-panning={Boolean(drag?.pan)}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={() => setDrag(null)}
        onPointerLeave={() => setHover(null)}
      >
        <svg viewBox="0 0 1000 180" preserveAspectRatio="none" aria-hidden="true">
          {pens.map((pen, i) => (
            <path
              key={pen.tag.id}
              data-pen={pen.slot}
              d={penPath(times, scaled[i], span, range)}
              fill="none"
              strokeLinecap="round"
              vectorEffect="non-scaling-stroke"
              strokeWidth={2}
            />
          ))}
        </svg>
        {selecting && (
          <div
            className="pen-selection"
            style={
              {
                "--from": percent(xFraction(span, Math.min(drag.start, drag.end))),
                "--to": percent(xFraction(span, Math.max(drag.start, drag.end))),
              } as CSSProperties
            }
          />
        )}
        {hover !== null && at !== null && (
          <div
            className="pen-cursor"
            data-flip={hover > 0.6}
            style={{ "--x": percent(hover) } as CSSProperties}
          >
            {readings.map(
              (r) =>
                r.scaled !== null && (
                  <i
                    key={r.pen.tag.id}
                    className="pen-snap"
                    data-pen={r.pen.slot}
                    style={{ "--y": percent(yFraction(range, r.scaled)) } as CSSProperties}
                  />
                ),
            )}
            <div className="pen-readout" role="status">
              <time className="mono">{precise(at)}</time>
              {readings.map((r) => (
                <span key={r.pen.tag.id} data-pen={r.pen.slot}>
                  <i className="pen-dot" />
                  {r.pen.tag.label}
                  <b className="mono">
                    {r.value === null
                      ? "—"
                      : `${formatReading(r.pen.tag, r.value)}${unitOf(r.pen.tag)}`}
                  </b>
                </span>
              ))}
            </div>
          </div>
        )}
      </div>
      <div className="times">
        {[0, 0.25, 0.5, 0.75, 1].map((t) => (
          <span key={t}>{time(timeAt(span, t))}</span>
        ))}
      </div>
    </div>
  );
}
