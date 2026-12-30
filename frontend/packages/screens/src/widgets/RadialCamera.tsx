import { useEffect, useState } from "react";
import { CameraOff, RefreshCw, Video } from "lucide-react";
import type { Source } from "@uptimehmi/model/opc.ts";
import { acceptsTag, limits, type Widget } from "@uptimehmi/model/screens.ts";
import type { Tag, Value } from "@uptimehmi/model/tags.ts";
import { originLabel } from "../TagOptions.tsx";
import { cameraSrc } from "../plugins/customWidgets.ts";
import { percentOf } from "./extraWidgets.tsx";
import { formatValue } from "../layout/format.ts";
import { widgetIcon } from "./registry.ts";
import { SlimNotice } from "./symbols.tsx";
import { variantOf } from "../layout/variants.ts";

type Camera = Extract<Widget, { kind: "camera" }>;

// A 270° arc open at the bottom: the circle's stroke starts at 3 o'clock, so turning it 135° starts it bottom-left.
const sweep = 75;
const ticks = Array.from({ length: 5 }, (_, i) => ((135 + i * 67.5) * Math.PI) / 180);

// A full ring starts at 12 o'clock and holds the value with its unit, and the label beneath them.
function Ring({
  percent,
  live,
  text,
  unit,
  scale,
  full = false,
  caption = "",
}: {
  percent: number;
  live: boolean;
  text: string;
  unit: string;
  scale?: { min: number; max: number };
  full?: boolean;
  caption?: string;
}) {
  const span = full ? 100 : sweep;
  const turn = full ? "rotate(-90 60 60)" : "rotate(135 60 60)";
  return (
    <svg className="sb-radial-ring" viewBox="0 0 120 120" aria-hidden="true">
      <circle
        cx="60"
        cy="60"
        r="48"
        className="sb-radial-track"
        pathLength="100"
        strokeDasharray={`${span} 100`}
        transform={turn}
      />
      {live && percent > 0 && (
        <circle
          cx="60"
          cy="60"
          r="48"
          className="sb-radial-fill"
          pathLength="100"
          strokeDasharray={`${(percent * span) / 100} 100`}
          transform={turn}
        />
      )}
      {scale &&
        !full &&
        ticks.map((a, i) => (
          <line
            key={i}
            className="sb-radial-tick"
            x1={60 + 37 * Math.cos(a)}
            y1={60 + 37 * Math.sin(a)}
            x2={60 + 33 * Math.cos(a)}
            y2={60 + 33 * Math.sin(a)}
          />
        ))}
      {full ? (
        <>
          <text x="60" y={caption ? 63 : 68} className="sb-radial-value">
            {text}
            {unit && (
              <tspan className="sb-radial-unit" dx="2">
                {unit}
              </tspan>
            )}
          </text>
          {caption && (
            <text x="60" y="80" className="sb-radial-caption">
              {caption}
            </text>
          )}
        </>
      ) : (
        <>
          <text x="60" y={unit ? 62 : 67} className="sb-radial-value">
            {text}
          </text>
          {unit && (
            <text x="60" y="78" className="sb-radial-unit">
              {unit}
            </text>
          )}
        </>
      )}
      {scale && !full && (
        <>
          <text x="27" y="112" className="sb-radial-limit">
            {scale.min}
          </text>
          <text x="93" y="112" className="sb-radial-limit">
            {scale.max}
          </text>
        </>
      )}
    </svg>
  );
}

export function RadialGauge({
  widget,
  tag,
  source,
  value,
}: {
  widget: Widget;
  tag?: Tag;
  source: Source;
  value: Value | undefined;
}) {
  const variant = variantOf(widget);
  const label = widget.label || "Untitled";
  const Icon = widgetIcon(widget);
  const full = widget.style?.ring ?? false;
  const caption = full && !widget.style?.hideHeader ? label : "";
  if (!tag || !acceptsTag("radial", tag)) {
    return variant === "card" ? (
      <>
        <div className="sb-card-head" title={label}>
          <Icon size={17} />
          <span>{label}</span>
        </div>
        <div className="sb-face danger">Binding unavailable · choose another tag</div>
      </>
    ) : (
      <SlimNotice label={label} variant={variant} />
    );
  }
  const live = typeof value === "number" && Number.isFinite(value);
  const percent = live ? percentOf(tag, value) : 0;
  const text = live ? formatValue(tag, value) : "—";
  const origin = originLabel(tag, source);
  const valueText = live ? `${text} ${tag.unit}` : "No signal";
  const meter = {
    role: "meter",
    "aria-label": label,
    "aria-valuemin": tag.min,
    "aria-valuemax": tag.max,
    "aria-valuenow": live ? value : undefined,
    "aria-valuetext": valueText,
  } as const;
  if (variant === "compact") {
    return (
      <div
        className="sb-cw"
        data-variant="compact"
        data-kind="radial"
        title={`${label} · ${origin}`}
      >
        {!widget.style?.hideHeader && <span className="sb-cw-label">{label}</span>}
        <span className="sb-cw-main" {...meter}>
          <span className="sb-radial-mini">
            <Ring percent={percent} live={live} text="" unit="" full={full} />
          </span>
          {live ? (
            <output className="sb-cw-value">
              {text}
              <small>{tag.unit}</small>
            </output>
          ) : (
            <span className="sb-cw-note">No signal</span>
          )}
        </span>
      </div>
    );
  }
  if (variant === "bare") {
    return (
      <div className="sb-radial" data-variant="bare" title={`${label} · ${origin}`} {...meter}>
        <Ring
          percent={percent}
          live={live}
          text={text}
          unit={tag.unit}
          full={full}
          caption={caption}
        />
      </div>
    );
  }
  // A full ring carries its label inside, so its card needs no header.
  if (full) {
    return (
      <div className="sb-face sb-radial" title={`${label} · ${origin}`} {...meter}>
        <Ring percent={percent} live={live} text={text} unit={tag.unit} full caption={caption} />
      </div>
    );
  }
  return (
    <>
      <div className="sb-card-head" title={`${label} · ${origin}`}>
        <Icon size={17} />
        <span>{label}</span>
        <small className="sb-origin">{origin}</small>
      </div>
      <div className="sb-face sb-radial" {...meter}>
        <Ring percent={percent} live={live} text={text} unit={tag.unit} scale={tag} />
      </div>
    </>
  );
}

export function CameraFeed({ widget }: { widget: Camera }) {
  const { url, refreshMs, fit, label } = widget;
  const [stamp, setStamp] = useState(0);
  const [failed, setFailed] = useState<{ url: string; stamp: number } | null>(null);

  useEffect(() => {
    if (!url || !refreshMs) return;
    const timer = setInterval(() => setStamp(Date.now()), refreshMs);
    return () => clearInterval(timer);
  }, [url, refreshMs]);

  if (!url) {
    return (
      <div className="sb-image-empty">
        <Video size={28} aria-hidden="true" />
        <span>{label}</span>
        <small>No camera address</small>
      </div>
    );
  }
  // A snapshot camera retries on its next refresh; a live stream waits for the operator.
  if (failed?.url === url && failed.stamp === stamp) {
    return (
      <div className="sb-image-empty" role="status">
        <CameraOff size={28} aria-hidden="true" />
        <span>{label}</span>
        <small>{refreshMs ? "Camera offline · retrying" : "Camera offline"}</small>
        {!refreshMs && (
          <button type="button" onClick={() => setStamp(Date.now())}>
            <RefreshCw size={14} />
            Retry
          </button>
        )}
      </div>
    );
  }
  return (
    <img
      className="sb-image sb-camera"
      src={cameraSrc(url, stamp)}
      alt={label}
      data-fit={fit}
      draggable={false}
      onError={() => setFailed({ url, stamp })}
    />
  );
}

export function CameraInspector({
  widget,
  onChange,
}: {
  widget: Camera;
  onChange: (next: Camera, typing?: boolean) => void;
}) {
  const { min, max } = limits.cameraRefresh;
  return (
    <>
      <label>
        Camera URL
        <input
          type="url"
          maxLength={limits.imageUrl}
          placeholder="http://camera.local/mjpeg or /snapshot.jpg"
          value={widget.url}
          onChange={(e) => onChange({ ...widget, url: e.target.value.trim() }, true)}
        />
      </label>
      <label>
        Refresh
        <select
          value={widget.refreshMs}
          onChange={(e) => onChange({ ...widget, refreshMs: Number(e.target.value) })}
        >
          {!refreshChoices.includes(widget.refreshMs) && (
            <option value={widget.refreshMs}>Every {widget.refreshMs} ms</option>
          )}
          {refreshChoices.map((ms) => (
            <option key={ms} value={ms}>
              {ms ? `Snapshot every ${ms / 1000} s` : "Live stream (MJPEG)"}
            </option>
          ))}
        </select>
      </label>
      <small>
        A live stream keeps one connection open; snapshots reload a still image. Saved layouts
        accept 0 or {min}–{max} ms.
      </small>
    </>
  );
}

const refreshChoices = [0, 500, 1000, 2000, 5000, 10_000, 30_000, 60_000];
