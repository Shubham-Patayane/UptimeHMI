import { useLayoutEffect, useRef, useState } from "react";
import type { DiagramItem, DiagramPipe, Widget } from "@uptimehmi/model/screens.ts";
import type { Tag, Value, Values } from "@uptimehmi/model/tags.ts";

export type Diagram = Extract<Widget, { kind: "diagram" }>;

// A pipe carries flow while its tag is on, or while a measured quantity is above zero.
export function isFlowing(value: Value | undefined): boolean {
  return typeof value === "boolean" ? value : typeof value === "number" && value > 0;
}

function fill(tag: Tag | undefined, value: Value | undefined): number {
  if (!tag || tag.type !== "number" || typeof value !== "number") return 0;
  return Math.min(1, Math.max(0, (value - tag.min) / (tag.max - tag.min)));
}

// How far each symbol reaches below its centre, in symbol units, so the caption clears it.
const below: Record<DiagramItem["type"], number> = {
  tank: 6,
  pump: 3.8,
  valve: 3,
  heater: 3.5,
  blower: 3.8,
};

export function Glyph({
  type,
  on,
  level,
}: {
  type: DiagramItem["type"];
  on: boolean;
  level: number;
}) {
  if (type === "tank")
    return (
      <>
        <rect
          x="-4"
          y="-6"
          width="8"
          height="12"
          rx="1.5"
          fill="var(--panel)"
          stroke="currentColor"
          strokeWidth=".3"
        />
        <rect
          x="-3.7"
          y={5.7 - 11.4 * level}
          width="7.4"
          height={11.4 * level}
          rx="1"
          fill="#3288ff"
          opacity=".55"
        />
      </>
    );
  if (type === "pump")
    return (
      <>
        <circle r="3.8" fill="var(--panel)" stroke="currentColor" strokeWidth=".3" />
        <path d="M-1.4 -1.8 L2 0 L-1.4 1.8 Z" fill="currentColor" />
      </>
    );
  if (type === "valve")
    return (
      <>
        <path
          d="M-4 -3 L0 0 L-4 3 Z M4 -3 L0 0 L4 3 Z"
          fill="var(--panel)"
          stroke="currentColor"
          strokeWidth=".3"
          strokeLinejoin="round"
        />
        <line x1="0" y1="0" x2="0" y2="-5" stroke="currentColor" strokeWidth=".3" />
        <line x1="-1.6" y1="-5" x2="1.6" y2="-5" stroke="currentColor" strokeWidth=".3" />
      </>
    );
  if (type === "heater")
    return (
      <>
        <rect
          x="-4.5"
          y="-3.5"
          width="9"
          height="7"
          rx="1.5"
          fill="var(--panel)"
          stroke="currentColor"
          strokeWidth=".3"
        />
        <polyline
          points="-3,0 -1.8,-2 -.6,2 .6,-2 1.8,2 3,0"
          fill="none"
          stroke={on ? "var(--red)" : "currentColor"}
          strokeWidth=".3"
          strokeLinejoin="round"
        />
      </>
    );
  return (
    <>
      <circle r="3.8" fill="var(--panel)" stroke="currentColor" strokeWidth=".3" />
      <path
        d="M0 0 L-2.2 -1.6 M0 0 L2.2 -1.6 M0 0 L0 2.6"
        stroke="currentColor"
        strokeWidth=".4"
        strokeLinecap="round"
      />
    </>
  );
}

export function DiagramView({
  widget,
  values,
  catalog,
}: {
  widget: Diagram;
  values: Values;
  catalog: Tag[];
}) {
  const host = useRef<SVGSVGElement>(null);
  const [size, setSize] = useState({ width: 400, height: 300 });
  useLayoutEffect(() => {
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      if (width && height) setSize({ width, height });
    });
    observer.observe(host.current!);
    return () => observer.disconnect();
  }, []);
  const { width, height } = size;
  const unit = Math.min(width, height) / 40;
  const at = (item: DiagramItem) => ({ x: (item.x / 100) * width, y: (item.y / 100) * height });
  const items = new Map(widget.items.map((item) => [item.id, item]));
  return (
    <svg
      ref={host}
      className="sb-diagram"
      viewBox={`0 0 ${width} ${height}`}
      role="img"
      aria-label={`Process diagram with ${widget.items.length} items and ${widget.pipes.length} pipes`}
    >
      {widget.pipes.map((pipe: DiagramPipe) => {
        const from = items.get(pipe.from);
        const to = items.get(pipe.to);
        if (!from || !to) return null;
        const a = at(from);
        const b = at(to);
        const middle = (a.x + b.x) / 2;
        return (
          <path
            key={pipe.id}
            d={`M${a.x} ${a.y} H${middle} V${b.y} H${b.x}`}
            fill="none"
            strokeWidth={Math.max(4, unit * 0.9)}
            strokeLinejoin="round"
            className={isFlowing(values[pipe.tag]) ? "sb-pipe sb-flow" : "sb-pipe"}
            data-tag={pipe.tag}
          />
        );
      })}
      {widget.items.map((item) => {
        const tag = catalog.find((t) => t.id === item.tag);
        const value = values[item.tag];
        const on = isFlowing(value);
        const { x, y } = at(item);
        const color = on
          ? item.type === "heater"
            ? "var(--red)"
            : "var(--green)"
          : "var(--muted)";
        return (
          <g key={item.id} className="sb-equipment" data-type={item.type} data-on={on}>
            <g transform={`translate(${x} ${y}) scale(${unit})`} style={{ color }}>
              <Glyph type={item.type} on={on} level={fill(tag, value)} />
            </g>
            <text x={x} y={y + below[item.type] * unit + 16} textAnchor="middle">
              {tag?.label ?? item.tag}
            </text>
          </g>
        );
      })}
    </svg>
  );
}
