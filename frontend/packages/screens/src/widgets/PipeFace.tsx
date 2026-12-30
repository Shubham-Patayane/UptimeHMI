import type { Widget } from "@uptimehmi/model/screens.ts";
import type { Values } from "@uptimehmi/model/tags.ts";
import { pipeArrows } from "../layout/pipeArrows.ts";

type Props = { widget: Extract<Widget, { kind: "pipe" }>; values: Values };

/** A pipe through its points. It moves while its tag is on or above zero. */
export function PipeFace({ widget, values }: Props) {
  const val = widget.tag ? values[widget.tag] : undefined;
  const flowing = typeof val === "boolean" ? val : typeof val === "number" && val > 0;
  const d = widget.points.map(([px, py], i) => `${i === 0 ? "M" : "L"} ${px} ${py}`).join(" ");
  return (
    <svg
      className="sb-pipe-widget"
      viewBox={`0 0 ${widget.w} ${widget.h}`}
      preserveAspectRatio="none"
      aria-label={widget.label || "Pipe"}
    >
      <path
        d={d}
        fill="none"
        stroke={widget.color || "var(--pipe)"}
        strokeWidth={widget.stroke}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {flowing && (
        <path
          d={d}
          fill="none"
          className={widget.reverse ? "sb-flow-rev" : "sb-flow"}
          data-fine={widget.arrows}
          strokeWidth={Math.max(
            widget.arrows ? 1.5 : 2,
            widget.stroke * (widget.arrows ? 0.25 : 0.4),
          )}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      )}
      {widget.arrows && (
        <path
          d={pipeArrows(widget.points, widget.stroke, widget.reverse)}
          fill={widget.color || "var(--pipe)"}
        />
      )}
    </svg>
  );
}
