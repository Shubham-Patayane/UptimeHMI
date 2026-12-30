import { TriangleAlert } from "lucide-react";
import { acceptsTag, type Widget } from "@uptimehmi/model/screens.ts";
import type { Tag, Value } from "@uptimehmi/model/tags.ts";
import { formatValue } from "../../layout/format.ts";
import { widgetIcon } from "../registry.ts";
import { variantOf } from "../../layout/variants.ts";
import { SymbolArt, shortId, type SymbolKind } from "./art.tsx";
import { SlimNotice, StatePill } from "./chrome.tsx";
import { Momentary } from "./momentary.tsx";

type Write = (id: string, value: Value) => Promise<void>;

const share = (tag: Tag, value: number) =>
  Math.min(1, Math.max(0, (value - tag.min) / (tag.max - tag.min)));

function stateText(kind: SymbolKind, active: boolean) {
  if (kind === "checkvalve") return active ? "Flow" : "No flow";
  if (kind === "filter") return active ? "In service" : "Idle";
  return active ? "Running" : "Stopped";
}

// Renders the symbol-library and general widgets; Screens.tsx delegates every kind in `ownsKind` here.
export function SymbolWidget({
  widget,
  tag,
  value,
  write,
}: {
  widget: Widget;
  tag?: Tag;
  value: Value | undefined;
  write?: Write;
}) {
  const { kind, label } = widget;
  if (kind === "label") return <div className="sb-sym-text">{label}</div>;
  if (kind === "rect")
    return (
      <div className="sb-sym-frame">
        <span>{label}</span>
      </div>
    );
  const Icon = widgetIcon(widget);
  const head = (
    <div className="sb-card-head" title={label}>
      <Icon size={17} />
      <span>{label}</span>
    </div>
  );
  const variant = variantOf(widget);
  const slim = kind === "button" && variant !== "card";
  if (!tag || !acceptsTag(kind, tag))
    return slim ? (
      <SlimNotice label={label} variant={variant} />
    ) : (
      <>
        {head}
        <div className="sb-face danger">Binding unavailable · choose another tag</div>
      </>
    );
  // Without a reading the drawing stays, idle and faded, with words that say why.
  const live =
    value !== undefined &&
    typeof value === tag.type &&
    (typeof value === "boolean" || Number.isFinite(value));
  if (kind === "button") {
    return (
      <Momentary
        tag={tag}
        label={label}
        value={value === true}
        write={live ? write : undefined}
        silent={!live}
        variant={variant}
        style={widget.style}
      />
    );
  }
  if (kind === "alarm")
    return (
      <div
        className="sb-sym-alarm"
        data-on={live && value === true}
        data-signal={live}
        role="status"
      >
        <TriangleAlert size={18} />
        <span>{label}</span>
        <strong>{live ? (value ? "Alarm" : "Normal") : "No signal"}</strong>
      </div>
    );
  const symbol = kind as SymbolKind;
  const numeric = live && typeof value === "number";
  const level = numeric ? share(tag, value) : live && value ? 1 : 0;
  const active = numeric ? value > tag.min : live && value === true;
  const reading = live ? formatValue(tag, value) : "—";
  return (
    <>
      {head}
      <div className="sb-sym" data-kind={symbol} data-active={active} data-signal={live}>
        <SymbolArt
          kind={symbol}
          level={level}
          id={shortId(label)}
          reading={reading}
          unit={numeric ? tag.unit : ""}
        />
        {!live && <span className="sb-note">No signal</span>}
        {live && symbol !== "sensor" && (
          <div className="sb-sym-reading">
            {symbol === "controlvalve" ? (
              `${Math.round(level * 100)} % open`
            ) : numeric ? (
              <>
                {reading}
                <small>{tag.unit}</small>
              </>
            ) : (
              <StatePill on={active}>{stateText(symbol, active)}</StatePill>
            )}
          </div>
        )}
      </div>
    </>
  );
}

// A static thumbnail of a general widget for the palette.
export function GeneralPreview({ kind }: { kind: "label" | "rect" | "button" | "alarm" }) {
  return (
    <svg viewBox="0 0 100 100" className="sb-sym-art" aria-hidden="true">
      {kind === "label" && (
        <text x="50" y="62" className="sb-sym-letter">
          Aa
        </text>
      )}
      {kind === "rect" && (
        <rect
          x="8"
          y="18"
          width="84"
          height="64"
          rx="4"
          className="sb-sym-frame-art"
          strokeWidth="3"
          strokeDasharray="8 5"
        />
      )}
      {kind === "button" && (
        <>
          <rect
            x="10"
            y="30"
            width="80"
            height="40"
            rx="10"
            className="sb-sym-body"
            strokeWidth="3.5"
          />
          <circle cx="50" cy="50" r="9" fill="currentColor" />
        </>
      )}
      {kind === "alarm" && (
        <>
          <rect x="6" y="32" width="88" height="36" rx="6" className="sb-sym-alarm-art" />
          <path d="M24 60 L32 42 L40 60 Z" fill="white" />
          <path d="M48 50 H84" stroke="white" strokeWidth="5" strokeLinecap="round" />
        </>
      )}
    </svg>
  );
}
