import type { Tag, Value } from "@uptimehmi/model/tags.ts";
import { formatValue } from "../layout/format.ts";
import { StatePill } from "./symbols.tsx";
import { noSignal } from "./noSignal.tsx";

export function PidSymbol({
  kind,
  tag,
  value,
}: {
  kind: "valve" | "heater" | "blower" | "pump";
  tag: Tag;
  value: Value | undefined;
}) {
  const numeric = typeof value === "number";
  const percent = numeric
    ? Math.min(100, Math.max(0, ((value - tag.min) / (tag.max - tag.min)) * 100))
    : value
      ? 100
      : 0;
  const active = numeric ? value > tag.min : value === true;
  const label =
    value === undefined ? (
      noSignal
    ) : numeric ? (
      <div className="sb-number">
        {formatValue(tag, value)}
        <small>{tag.unit}</small>
      </div>
    ) : (
      <StatePill on={active}>
        {kind === "valve" ? (active ? "Open" : "Closed") : active ? "Running" : "Stopped"}
      </StatePill>
    );

  return (
    <div className="sb-pid" data-kind={kind} data-active={active} data-signal={value !== undefined}>
      {kind === "valve" && (
        <svg viewBox="0 0 110 90" aria-hidden="true">
          <line
            x1="4"
            y1="56"
            x2="22"
            y2="56"
            stroke="var(--muted)"
            strokeWidth="5"
            strokeLinecap="round"
          />
          <line
            x1="88"
            y1="56"
            x2="106"
            y2="56"
            stroke="var(--muted)"
            strokeWidth="5"
            strokeLinecap="round"
          />
          <polygon
            points="22,36 55,56 22,76"
            className="sb-pid-body"
            strokeWidth="3.5"
            strokeLinejoin="round"
          />
          <polygon
            points="88,36 55,56 88,76"
            className="sb-pid-body"
            strokeWidth="3.5"
            strokeLinejoin="round"
          />
          <line x1="55" y1="56" x2="55" y2="24" stroke="currentColor" strokeWidth="3.5" />
          <path
            d="M35 24 A20 14 0 0 1 75 24 Z"
            className="sb-pid-body"
            strokeWidth="3.5"
            strokeLinejoin="round"
          />
        </svg>
      )}
      {kind === "heater" && (
        <svg viewBox="0 0 100 100" aria-hidden="true">
          <rect
            x="14"
            y="16"
            width="72"
            height="68"
            rx="14"
            className="sb-pid-shell"
            strokeWidth="3.5"
          />
          <line
            x1="4"
            y1="36"
            x2="14"
            y2="36"
            stroke="var(--muted)"
            strokeWidth="5"
            strokeLinecap="round"
          />
          <line
            x1="86"
            y1="64"
            x2="96"
            y2="64"
            stroke="var(--muted)"
            strokeWidth="5"
            strokeLinecap="round"
          />
          <polyline
            points="24,50 32,34 42,66 52,34 62,66 70,50 76,50"
            fill="none"
            stroke="currentColor"
            strokeWidth="4.5"
            strokeLinecap="round"
            strokeLinejoin="round"
            opacity={active ? 0.35 + 0.65 * (percent / 100) : 0.45}
          />
        </svg>
      )}
      {kind === "blower" && (
        <svg viewBox="0 0 100 100" aria-hidden="true">
          <path
            d="M50 14 H90 V40 H78 A34 34 0 1 1 50 14 Z"
            className="sb-pid-shell"
            strokeWidth="3.5"
            strokeLinejoin="round"
          />
          <g className="sb-pid-rotor">
            <circle cx="50" cy="52" r="7" fill="currentColor" />
            <path d="M50 45 C54 32 62 28 60 39 C58 45 53 47 50 45 Z" fill="currentColor" />
            <path
              d="M50 45 C54 32 62 28 60 39 C58 45 53 47 50 45 Z"
              fill="currentColor"
              transform="rotate(90 50 52)"
            />
            <path
              d="M50 45 C54 32 62 28 60 39 C58 45 53 47 50 45 Z"
              fill="currentColor"
              transform="rotate(180 50 52)"
            />
            <path
              d="M50 45 C54 32 62 28 60 39 C58 45 53 47 50 45 Z"
              fill="currentColor"
              transform="rotate(270 50 52)"
            />
          </g>
        </svg>
      )}
      {kind === "pump" && (
        <svg viewBox="0 0 100 100" aria-hidden="true">
          <line
            x1="6"
            y1="54"
            x2="20"
            y2="54"
            stroke="var(--muted)"
            strokeWidth="5"
            strokeLinecap="round"
          />
          <path
            d="M50 22 H88 V42 H76"
            className="sb-pid-shell"
            strokeWidth="3.5"
            strokeLinejoin="round"
          />
          <circle cx="50" cy="54" r="30" className="sb-pid-shell" strokeWidth="3.5" />
          <g className="sb-pid-rotor">
            <polygon points="39,38 69,54 39,70" fill="currentColor" opacity=".85" />
          </g>
          <path
            d="M34 86 L42 78 M66 86 L58 78 M28 86 H72"
            stroke="var(--muted)"
            strokeWidth="3.5"
            strokeLinecap="round"
          />
        </svg>
      )}
      {label}
    </div>
  );
}
