import type { PipePoint } from "@uptimehmi/model/screens.ts";

type Props = {
  size: { width: number; height: number };
  points: PipePoint[];
  cursor: PipePoint | null;
};

/** The pipe being drawn, with a dashed line to the pointer. */
export function PipeOverlay({ size, points, cursor }: Props) {
  return (
    <svg className="sb-draw-overlay" viewBox={`0 0 ${size.width} ${size.height}`}>
      {points.length >= 2 && (
        <polyline
          fill="none"
          stroke="var(--accent)"
          strokeWidth={8}
          strokeLinecap="round"
          strokeLinejoin="round"
          points={points.map((p) => p.join(",")).join(" ")}
        />
      )}
      {points.length >= 1 && cursor && (
        <line
          x1={points.at(-1)![0]}
          y1={points.at(-1)![1]}
          x2={cursor[0]}
          y2={cursor[1]}
          stroke="var(--accent)"
          strokeWidth={4}
          strokeDasharray="8 6"
        />
      )}
      {points.map((p, i) => (
        <circle
          key={i}
          cx={p[0]}
          cy={p[1]}
          r={5}
          fill="var(--panel)"
          stroke="var(--accent)"
          strokeWidth={2.5}
        />
      ))}
      {cursor && <circle cx={cursor[0]} cy={cursor[1]} r={4} fill="var(--accent)" />}
    </svg>
  );
}
