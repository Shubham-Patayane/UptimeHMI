import type { CSSProperties } from "react";
import { ArrowLeft, ArrowRight, X } from "lucide-react";
import { limits, type ChartBar, type Widget } from "@uptimehmi/model/screens.ts";
import type { Tag, Values } from "@uptimehmi/model/tags.ts";
import { themeColor } from "../../layout/themeColor.ts";
import { formatValue, withDecimals, withFormat } from "../../layout/format.ts";

type BarChartWidget = Extract<Widget, { kind: "barchart" }>;

// Every bar shares one scale from zero: the chart's maximum, else the largest bar on screen.
export function BarChart({
  widget,
  values,
  catalog,
}: {
  widget: BarChartWidget;
  values: Values;
  catalog: Tag[];
}) {
  const { style } = widget;
  const bars = widget.bars.map((bar) => {
    const found = catalog.find((t) => t.id === bar.tag);
    const value = values[bar.tag];
    return {
      bar,
      tag: found && withFormat(withDecimals(found, style?.decimals), style?.format),
      value: typeof value === "number" && Number.isFinite(value) ? value : undefined,
    };
  });
  if (!bars.length) return <p className="sb-extra-empty">No bars yet.</p>;
  const top = widget.max || Math.max(0, ...bars.map((b) => b.value ?? 0)) || 1;
  return (
    <div className="sb-barchart" role="list">
      {bars.map(({ bar, tag, value }, i) => {
        const caption = bar.label || tag?.label || bar.tag;
        const shown = tag && value !== undefined ? formatValue(tag, value) : "—";
        return (
          <div
            key={i}
            className="sb-barchart-col"
            role="listitem"
            aria-label={`${caption}: ${shown} ${tag?.unit ?? ""}`.trim()}
          >
            <div className="sb-barchart-track">
              <span className="sb-barchart-value">
                {shown}
                {tag?.unit && value !== undefined && <small>{tag.unit}</small>}
              </span>
              <span
                className="sb-barchart-bar"
                style={
                  {
                    "--bar": `${Math.min(100, Math.max(0, ((value ?? 0) / top) * 100))}%`,
                    ...(bar.color ? { "--bar-color": bar.color } : {}),
                  } as CSSProperties
                }
              />
            </div>
            <span className="sb-barchart-label" title={caption}>
              {caption}
            </span>
          </div>
        );
      })}
    </div>
  );
}

const barColors = ["#f5c04a", "#2fd0b5", "#a78bfa", "#4aa3ff", "#f26b1d", "#e5534b"];

export function BarChartInspector({
  widget,
  catalog,
  onChange,
}: {
  widget: BarChartWidget;
  catalog: Tag[];
  onChange: (next: Widget, typing?: boolean) => void;
}) {
  const numeric = catalog.filter((t) => t.type === "number");
  const { bars } = widget;
  const setBars = (next: ChartBar[], typing = false) => onChange({ ...widget, bars: next }, typing);
  const edit = (i: number, patch: Partial<ChartBar>, typing = false) =>
    setBars(
      bars.map((b, j) => (j === i ? { ...b, ...patch } : b)),
      typing,
    );
  const move = (i: number, to: number) =>
    setBars(bars.map((b, j) => (j === i ? bars[to] : j === to ? bars[i] : b)));
  const add = () => {
    const tag = numeric.find((t) => !bars.some((b) => b.tag === t.id)) ?? numeric[0];
    setBars([
      ...bars,
      { tag: tag.id, label: "", color: barColors[bars.length % barColors.length] },
    ]);
  };
  return (
    <>
      {bars.map((bar, i) => {
        const name = `Bar ${i + 1}`;
        const tag = numeric.find((t) => t.id === bar.tag);
        return (
          <div key={i} className="sb-appear">
            <div className="sb-row">
              <select
                aria-label={`${name} tag`}
                value={bar.tag}
                onChange={(e) => edit(i, { tag: e.target.value })}
              >
                {!tag && (
                  <option value={bar.tag} disabled>
                    Binding unavailable
                  </option>
                )}
                {numeric.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.label}
                    {t.unit && ` (${t.unit})`}
                  </option>
                ))}
              </select>
              <input
                type="color"
                aria-label={`${name} colour`}
                title={bar.color || "Accent"}
                value={bar.color || themeColor("--accent")}
                onChange={(e) => edit(i, { color: e.target.value }, true)}
              />
            </div>
            <div className="sb-row">
              <input
                aria-label={`${name} caption`}
                placeholder={tag?.label ?? "Caption"}
                maxLength={limits.label}
                value={bar.label}
                onChange={(e) => edit(i, { label: e.target.value }, true)}
              />
              <button
                type="button"
                aria-label={`Move ${name.toLowerCase()} left`}
                title="Move left"
                disabled={!i}
                onClick={() => move(i, i - 1)}
              >
                <ArrowLeft size={12} />
              </button>
              <button
                type="button"
                aria-label={`Move ${name.toLowerCase()} right`}
                title="Move right"
                disabled={i === bars.length - 1}
                onClick={() => move(i, i + 1)}
              >
                <ArrowRight size={12} />
              </button>
              <button
                type="button"
                className="sb-remove"
                aria-label={`Remove ${name.toLowerCase()}`}
                title="Remove bar"
                onClick={() => setBars(bars.filter((_, j) => j !== i))}
              >
                <X size={12} />
              </button>
            </div>
          </div>
        );
      })}
      <button
        type="button"
        disabled={bars.length >= limits.chartBars || !numeric.length}
        onClick={add}
        title={bars.length >= limits.chartBars ? `Up to ${limits.chartBars} bars` : undefined}
      >
        + Add bar
      </button>
      <label>
        Scale maximum
        <input
          type="number"
          min={0}
          step="any"
          value={widget.max}
          onChange={(e) => {
            const max = Number(e.target.value);
            if (e.target.value !== "" && Number.isFinite(max) && max >= 0)
              onChange({ ...widget, max }, true);
          }}
        />
      </label>
      <small>
        0 scales every bar to the largest one. Number format and decimals are under Look.
      </small>
    </>
  );
}
