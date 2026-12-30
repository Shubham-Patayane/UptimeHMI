import { useId } from "react";
import { type Kind } from "@uptimehmi/model/screens.ts";
import "../../css/symbols.css";

export const symbolKinds = [
  "motor",
  "mixer",
  "compressor",
  "heatexchanger",
  "filter",
  "checkvalve",
  "controlvalve",
  "sensor",
  "silo",
  "vessel",
] as const;
export type SymbolKind = (typeof symbolKinds)[number];
const ownKinds: readonly Kind[] = [...symbolKinds, "label", "rect", "button", "alarm"];

export const ownsKind = (kind: Kind) => ownKinds.includes(kind);

// ISA bubbles carry a short tag such as "LT-101": keep one from the label, else use its initials.
export function shortId(label: string): string {
  const coded = label.match(/\b[A-Z]{1,4}-?\d{1,4}[A-Z]?\b/);
  if (coded) return coded[0];
  return label
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 3)
    .map((word) => word[0].toUpperCase())
    .join("");
}

const port = (x1: number, y1: number, x2: number, y2: number) => (
  <line
    x1={x1}
    y1={y1}
    x2={x2}
    y2={y2}
    className="sb-sym-port"
    strokeWidth="5"
    strokeLinecap="round"
  />
);

// Every symbol draws in a 100×100 box; `level` is the 0–1 share of the tag range.
export function SymbolArt({
  kind,
  level,
  id = "",
  reading = "",
  unit = "",
}: {
  kind: SymbolKind;
  level: number;
  id?: string;
  reading?: string;
  unit?: string;
}) {
  const clip = useId();
  const content = (() => {
    switch (kind) {
      case "motor":
        return (
          <>
            {port(80, 50, 96, 50)}
            <circle cx="46" cy="50" r="32" className="sb-sym-shell" strokeWidth="3.5" />
            <circle
              cx="46"
              cy="50"
              r="24"
              className="sb-sym-rotor sb-sym-ring"
              strokeWidth="3"
              strokeDasharray="8 7"
            />
            <text x="46" y="51" className="sb-sym-letter">
              M
            </text>
            <path d="M26 88 H66" className="sb-sym-port" strokeWidth="3.5" strokeLinecap="round" />
          </>
        );
      case "mixer":
        return (
          <>
            <rect
              x="38"
              y="2"
              width="24"
              height="16"
              rx="3"
              className="sb-sym-shell"
              strokeWidth="3"
            />
            <path
              d="M14 26 V80 Q14 96 30 96 H70 Q86 96 86 80 V26"
              className="sb-sym-shell"
              strokeWidth="3.5"
            />
            <line x1="50" y1="18" x2="50" y2="78" stroke="currentColor" strokeWidth="3.5" />
            <g className="sb-sym-rotor">
              <path
                d="M50 78 L28 70 Q24 78 28 86 Z M50 78 L72 70 Q76 78 72 86 Z"
                fill="currentColor"
              />
              <circle cx="50" cy="78" r="4" fill="currentColor" />
            </g>
          </>
        );
      case "compressor":
        return (
          <>
            {port(2, 50, 18, 50)}
            {port(82, 50, 98, 50)}
            <circle cx="50" cy="50" r="32" className="sb-sym-shell" strokeWidth="3.5" />
            <g className="sb-sym-rotor">
              <path
                d="M26 30 L76 40 M26 70 L76 60"
                stroke="currentColor"
                strokeWidth="3.5"
                strokeLinecap="round"
              />
            </g>
          </>
        );
      case "heatexchanger":
        return (
          <>
            {port(2, 50, 18, 50)}
            {port(82, 50, 98, 50)}
            {port(50, 2, 50, 18)}
            {port(50, 82, 50, 98)}
            <circle cx="50" cy="50" r="32" className="sb-sym-shell" strokeWidth="3.5" />
            <polyline
              points="18,50 30,50 38,34 50,66 62,34 70,50 82,50"
              className="sb-sym-coil"
              strokeWidth="4"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </>
        );
      case "filter":
        return (
          <>
            {port(50, 2, 50, 14)}
            {port(50, 86, 50, 98)}
            <rect
              x="24"
              y="14"
              width="52"
              height="72"
              rx="6"
              className="sb-sym-body"
              strokeWidth="3.5"
            />
            <path d="M24 50 H76" stroke="currentColor" strokeWidth="3" strokeDasharray="6 5" />
            <path d="M32 26 L68 74" stroke="currentColor" strokeWidth="2" opacity=".5" />
          </>
        );
      case "checkvalve":
        return (
          <>
            {port(2, 60, 20, 60)}
            {port(80, 60, 98, 60)}
            <polygon
              points="20,38 62,60 20,82"
              className="sb-sym-body"
              strokeWidth="3.5"
              strokeLinejoin="round"
            />
            <line
              x1="64"
              y1="36"
              x2="64"
              y2="84"
              stroke="currentColor"
              strokeWidth="4"
              strokeLinecap="round"
            />
            <path
              d="M30 18 H66 M58 11 L66 18 L58 25"
              className="sb-sym-arrow"
              strokeWidth="3"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </>
        );
      case "controlvalve":
        return (
          <>
            {port(2, 66, 18, 66)}
            {port(82, 66, 98, 66)}
            <polygon
              points="18,48 50,66 18,84"
              className="sb-sym-body"
              strokeWidth="3.5"
              strokeLinejoin="round"
              fillOpacity={0.25 + 0.75 * level}
            />
            <polygon
              points="82,48 50,66 82,84"
              className="sb-sym-body"
              strokeWidth="3.5"
              strokeLinejoin="round"
              fillOpacity={0.25 + 0.75 * level}
            />
            <line x1="50" y1="66" x2="50" y2="28" stroke="currentColor" strokeWidth="3.5" />
            <path
              d="M26 28 A24 18 0 0 1 74 28 Z"
              className="sb-sym-shell"
              strokeWidth="3.5"
              strokeLinejoin="round"
            />
          </>
        );
      case "sensor":
        return (
          <>
            <circle cx="50" cy="50" r="44" className="sb-sym-shell" strokeWidth="3" />
            <line x1="6" y1="50" x2="94" y2="50" stroke="currentColor" strokeWidth="2.5" />
            <text x="50" y="34" className="sb-sym-bubble-id">
              {id}
            </text>
            <text x="50" y="70" className="sb-sym-bubble-value">
              {reading}
            </text>
            {unit && (
              <text x="50" y="84" className="sb-sym-bubble-unit">
                {unit}
              </text>
            )}
          </>
        );
      case "silo":
      case "vessel": {
        const outline =
          kind === "silo"
            ? "M22 6 H78 V62 L56 90 H44 L22 62 Z"
            : "M24 20 Q24 4 50 4 Q76 4 76 20 V80 Q76 96 50 96 Q24 96 24 80 Z";
        return (
          <>
            <clipPath id={clip}>
              <path d={outline} />
            </clipPath>
            <rect
              x="0"
              y={96 - 92 * level}
              width="100"
              height={92 * level + 4}
              className="sb-sym-fill"
              clipPath={`url(#${clip})`}
            />
            <path d={outline} className="sb-sym-vessel" strokeWidth="3.5" strokeLinejoin="round" />
            {kind === "silo" && port(50, 90, 50, 99)}
          </>
        );
      }
    }
  })();
  return (
    <svg viewBox="0 0 100 100" className="sb-sym-art" aria-hidden="true">
      {content}
    </svg>
  );
}
