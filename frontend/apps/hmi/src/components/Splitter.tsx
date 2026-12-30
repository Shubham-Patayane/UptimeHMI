import { useState, type PointerEvent } from "react";
import type { Pane } from "./panes.ts";
import "./splitter.css";

// Drag handle between two panes. `side` is where the pane it sizes sits, so dragging toward the canvas grows it.
export function Splitter({
  label,
  pane,
  width,
  side,
  step = 16,
  onChange,
}: {
  label: string;
  pane: Pane;
  width: number;
  side: "left" | "right";
  /** Pixels per arrow key press. */
  step?: number;
  onChange: (width: number) => void;
}) {
  const [drag, setDrag] = useState<{ x: number; width: number } | null>(null);
  const sign = side === "left" ? 1 : -1;

  function follow(e: PointerEvent) {
    if (drag) onChange(drag.width + (e.clientX - drag.x) * sign);
  }

  return (
    <div
      className="splitter"
      role="separator"
      aria-orientation="vertical"
      aria-label={label}
      tabIndex={0}
      aria-valuenow={width}
      aria-valuemin={pane.min}
      aria-valuemax={pane.max}
      data-dragging={!!drag}
      title="Drag to resize · double-click to reset"
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        e.preventDefault();
        e.currentTarget.setPointerCapture(e.pointerId);
        setDrag({ x: e.clientX, width });
      }}
      onPointerMove={follow}
      onPointerUp={() => setDrag(null)}
      onPointerCancel={() => setDrag(null)}
      onDoubleClick={() => onChange(pane.initial)}
      onKeyDown={(e) => {
        const by = e.shiftKey ? step * 3 : step;
        const delta = { ArrowLeft: -by, ArrowRight: by }[e.key];
        if (delta) onChange(width + delta * sign);
        else if (e.key === "Home") onChange(pane.min);
        else if (e.key === "End") onChange(pane.max);
        else if (e.key === "Enter") onChange(pane.initial);
        else return;
        e.preventDefault();
      }}
    />
  );
}
