import type { CSSProperties } from "react";
import type { Kind, Widget } from "@uptimehmi/model/screens.ts";
import type { Tag, Value, Values } from "@uptimehmi/model/tags.ts";
import { tracePath } from "../trends/trendMath.ts";
import { Trace } from "../trends/Trace.tsx";
import { time } from "@uptimehmi/model/time.ts";
import { evaluateExpression } from "../layout/expressions.ts";
import { formatValue } from "../layout/format.ts";
import { trendReading, trendWindow, type TrendFeed } from "../layout/trend.ts";
import { useScreenText } from "../layout/translations.ts";
import { loadValueMaps, lookupValueMap } from "../layout/valueMaps.ts";
import { expressionKind } from "../layout/variants.ts";
import { Meter } from "./Meter.tsx";
import { noSignal } from "./noSignal.tsx";

export function PanelTrend({
  tag,
  value,
  minutes,
  feed,
}: {
  tag: Tag;
  value?: Value;
  minutes: number;
  feed: TrendFeed;
}) {
  const current = trendReading(tag, value, feed);
  const { samples, data, last, stale } = trendWindow(feed.history, tag, feed.at, minutes);
  return (
    <div className="sb-trend">
      <div className="sb-trend-line">
        {typeof current === "number" ? (
          <span className="sb-number">
            {formatValue(tag, current)}
            <small>{tag.unit}</small>
          </span>
        ) : (
          <strong className="danger">{current}</strong>
        )}
        <span>{minutes} min</span>
      </div>
      {last === undefined ? (
        <p className="empty">No recorded readings in this window.</p>
      ) : (
        <>
          <Trace samples={samples} tag={tag} data={data} />
          <div className="sb-trend-line">
            <span>
              Min {formatValue(tag, Math.min(...data.values))} · Max{" "}
              {formatValue(tag, Math.max(...data.values))} {tag.unit}
            </span>
            <span className={stale ? "danger" : undefined}>
              {stale ? "Stale history" : "Last sample"} · {time(last)}
            </span>
          </div>
        </>
      )}
    </div>
  );
}

const sparkMinutes = 5;

// A faint line of the last few minutes behind a reading card's value, from the feed the trend panels use.
export function Sparkline({ tag, feed }: { tag: Tag; feed: TrendFeed }) {
  const { samples, data } = trendWindow(feed.history, tag, feed.at, sparkMinutes);
  if (data.values.length < 2) return null;
  const high = Math.max(...data.values);
  const low = Math.min(...data.values);
  const pad = (high - low) * 0.15 || 1;
  return (
    <svg className="sb-spark" viewBox="0 0 1000 180" preserveAspectRatio="none" aria-hidden="true">
      <path d={tracePath(samples, data.points, high + pad, low - pad)} />
    </svg>
  );
}

/** What a card shows while its tag has no reading: the same drawing, empty and faded. */
export function SilentFace({ kind, tag, label }: { kind: Kind; tag: Tag; label: string }) {
  if (tag.type === "number") return <Meter kind={kind} tag={tag} value={undefined} />;
  if (kind !== "indicator" && kind !== "toggle") return noSignal;
  return (
    <div className="sb-state" data-signal="false">
      <span>
        <i />
        {noSignal}
      </span>
      {kind === "toggle" && (
        <button type="button" role="switch" aria-checked={false} aria-label={label} disabled />
      )}
    </div>
  );
}

export function MappedReading({ tag, value, mapId }: { tag: Tag; value: number; mapId: string }) {
  const tr = useScreenText();
  const entry = lookupValueMap(loadValueMaps(), mapId, value);
  const reading = <Meter kind="reading" tag={tag} value={value} />;
  if (!entry) return reading;
  return (
    <div className="sb-mapped">
      {reading}
      <span className="sb-map-pill" style={{ "--pill": entry.color } as CSSProperties}>
        {tr(entry.text)}
      </span>
    </div>
  );
}

export function expressionText(widget: Widget, values: Values): string | null {
  const expression = widget.style?.expression;
  if (!expression || !expressionKind(widget)) return null;
  const result = evaluateExpression(expression, values);
  if (result === null) return null;
  if (typeof result === "boolean") return result ? "On" : "Off";
  if (typeof result === "number") {
    return formatValue(
      { min: 0, max: 10, decimals: widget.style?.decimals, format: widget.style?.format },
      result,
    );
  }
  return result;
}
