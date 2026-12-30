import { useId, type ReactNode } from "react";
import type { Kind } from "@uptimehmi/model/screens.ts";

/**
 * Thin line drawings for plant schematics. Bodies reach the edge of their box, so a pipe drawn up to the box meets
 * the equipment. Only the `glyph` takes the state colour; outlines stay neutral.
 */
export const schematicKinds = [
  "heatpump",
  "buffertank",
  "hopper",
  "agitator",
  "inlinepump",
  "gascompressor",
  "fan",
  "drivemotor",
  "shutoffvalve",
  "modulatingvalve",
  "nonreturnvalve",
  "strainer",
  "radiator",
  "plateexchanger",
] as const satisfies readonly Kind[];
export type SchematicKind = (typeof schematicKinds)[number];

const body = (d: string) => <path d={d} className="sb-line-body" />;
const glyph = (d: string) => <path d={d} className="sb-line-glyph" />;
const wheel = <circle cx="34" cy="34" r="32" className="sb-line-body" />;

type Drawing = { box: readonly [number, number]; art: ReactNode };

const drawings: Record<Exclude<SchematicKind, "buffertank" | "hopper">, Drawing> = {
  heatpump: {
    box: [88, 130],
    art: (
      <>
        <rect x="2" y="2" width="84" height="126" rx="3" className="sb-line-body" />
        {glyph(
          "M86 37.5H26a5.5 5.5 0 0 0 0 11H62a5.5 5.5 0 0 1 0 11H26a5.5 5.5 0 0 0 0 11H62a5.5 5.5 0 0 1 0 11H26a5.5 5.5 0 0 0 0 11H86",
        )}
      </>
    ),
  },
  agitator: {
    box: [88, 126],
    art: (
      <>
        <rect x="34" y="2" width="20" height="14" rx="2" className="sb-line-body" />
        {body("M4 32a40 12 0 0 1 80 0V112a40 12 0 0 1-80 0Z")}
        {glyph("M44 16V92M26 83V101L62 83V101Z")}
      </>
    ),
  },
  inlinepump: {
    box: [68, 68],
    art: (
      <>
        {wheel}
        {glyph("M19 5.6L66 34 19 62.4")}
      </>
    ),
  },
  gascompressor: {
    box: [68, 68],
    art: (
      <>
        {wheel}
        {glyph("M9.5 13.6L63.2 21.1M9.5 54.4L63.2 46.9")}
      </>
    ),
  },
  fan: {
    box: [68, 68],
    art: (
      <>
        {wheel}
        {[0, 120, 240].map((turn) => (
          <path
            key={turn}
            d="M34 30C28 20 32 9 41 11C48 14 45 25 37 31"
            transform={`rotate(${turn} 34 34)`}
            className="sb-line-glyph"
          />
        ))}
        <circle cx="34" cy="34" r="4" className="sb-line-glyph" />
      </>
    ),
  },
  drivemotor: {
    box: [84, 74],
    art: (
      <>
        {body("M66 34H82M18 61.7V72M50 61.7V72M10 72H58")}
        {wheel}
        {glyph("M24 46V22L34 36 44 22V46")}
      </>
    ),
  },
  shutoffvalve: {
    box: [84, 60],
    art: <path d="M2 4V56L82 4V56Z" className="sb-line-valve" />,
  },
  modulatingvalve: {
    box: [84, 92],
    art: (
      <>
        {body("M42 62V26M22 26a20 20 0 0 1 40 0Z")}
        <path d="M2 36V88L82 36V88Z" className="sb-line-valve" />
      </>
    ),
  },
  nonreturnvalve: {
    box: [84, 60],
    art: (
      <>
        <path d="M2 4L80 30 2 56Z" className="sb-line-valve" />
        {body("M81 4V56")}
      </>
    ),
  },
  strainer: {
    box: [84, 60],
    art: (
      <>
        {body("M42 2L82 30 42 58 2 30Z")}
        <path d="M42 6V54" className="sb-line-glyph" strokeDasharray="5 6" />
      </>
    ),
  },
  radiator: {
    box: [100, 88],
    art: (
      <>
        <rect x="2" y="2" width="96" height="84" rx="4" className="sb-line-body" />
        {glyph("M18 16V72M34 16V72M50 16V72M66 16V72M82 16V72")}
      </>
    ),
  },
  plateexchanger: {
    box: [88, 88],
    art: (
      <>
        <rect x="2" y="2" width="84" height="84" rx="4" className="sb-line-body" />
        {glyph(
          "M19 14L31 29 19 44 31 59 19 74M38 14L50 29 38 44 50 59 38 74M57 14L69 29 57 44 69 59 57 74",
        )}
      </>
    ),
  },
};

const shells = {
  buffertank: {
    box: [88, 150],
    outline: "M4 14a40 12 0 0 1 80 0V128a40 12 0 0 1-80 0Z",
    inside: "M8 16a36 9 0 0 1 72 0V126a36 9 0 0 1-72 0Z",
    top: 7,
    bottom: 135,
  },
  hopper: {
    box: [88, 140],
    outline: "M4 3H84V86L54 128H34L4 86Z",
    inside: "M8 7H80V85L52 124H36L8 85Z",
    top: 7,
    bottom: 124,
  },
} as const;

/** A vessel filled to `level`, or filled whole with warm to cold layers when it shows a temperature. */
function Shell({
  kind,
  level,
  layered,
}: {
  kind: keyof typeof shells;
  level: number;
  layered: boolean;
}) {
  const id = useId();
  const { outline, inside, top, bottom } = shells[kind];
  const height = (bottom - top) * level;
  return (
    <>
      {kind === "buffertank"
        ? body("M18 134V148M70 134V148M10 148H78")
        : body("M34 128H54L49 138H39Z")}
      {body(outline)}
      {layered ? (
        <>
          <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
            <stop offset="10%" className="sb-line-warm" />
            <stop offset="90%" className="sb-line-cool" />
          </linearGradient>
          <path d={inside} fill={`url(#${id})`} />
        </>
      ) : (
        <>
          <clipPath id={id}>
            <path d={inside} />
          </clipPath>
          <g clipPath={`url(#${id})`}>
            <rect x="0" y={bottom - height} width="88" height={height} className="sb-line-fill" />
            {level > 0 && level < 1 && (
              <path d={`M0 ${bottom - height}H88`} className="sb-line-surface" />
            )}
          </g>
        </>
      )}
      {kind === "buffertank" && (
        <path d="M2 30V42M2 85V97M86 30V42M86 112V124" className="sb-line-flange" />
      )}
    </>
  );
}

export function SchematicArt({
  kind,
  level = 0,
  layered = false,
}: {
  kind: SchematicKind;
  /** Share of the tag's range, 0 to 1. */
  level?: number;
  layered?: boolean;
}) {
  const shell = kind === "buffertank" || kind === "hopper";
  const [width, height] = shell ? shells[kind].box : drawings[kind].box;
  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="sb-line-art" aria-hidden="true">
      {shell ? <Shell kind={kind} level={level} layered={layered} /> : drawings[kind].art}
    </svg>
  );
}
