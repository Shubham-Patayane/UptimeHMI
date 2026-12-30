import { Plus, Waypoints } from "lucide-react";
import type { PipePoint } from "@uptimehmi/model/screens.ts";
import type { Arrange } from "@uptimehmi/screens/layout/arrange.ts";
import { AlignTools } from "./AlignTools.tsx";

type Props = {
  /** The points of the pipe being drawn, or null. */
  drawing: PipePoint[] | null;
  /** The surface holds as many widgets as it may. */
  full: boolean;
  /** Selected widgets that can be edited. */
  count: number;
  /** One pipe is selected, so its points can be dragged. */
  bending: boolean;
  arrange: (op: Arrange) => void;
  onAdd: () => void;
  onDraw: () => void;
  onFinish: () => void;
  onCancel: () => void;
};

/** The bar above the canvas. */
export function CanvasTools({
  drawing,
  full,
  count,
  bending,
  arrange,
  onAdd,
  onDraw,
  onFinish,
  onCancel,
}: Props) {
  return (
    <div className="sb-row sb-canvas-tools">
      {drawing ? (
        <>
          <button className="btn primary" disabled={drawing.length < 2} onClick={onFinish}>
            <Waypoints size={14} />
            Finish pipe ({drawing.length} pts)
          </button>
          <button onClick={onCancel}>Cancel (Esc)</button>
          <small>
            Click points on canvas (90° snap · Alt free) · double-click or Enter to finish
          </small>
        </>
      ) : (
        <>
          <button disabled={full} onClick={onAdd} title="Browse all widgets by category">
            <Plus size={14} />
            Add widget…
          </button>
          <button disabled={full} onClick={onDraw} title="Click points on canvas to route a pipe">
            <Waypoints size={14} />
            Draw pipe
          </button>
          {count > 1 ? (
            <>
              <span className="sb-divider" aria-hidden="true" />
              <AlignTools count={count} arrange={arrange} />
              <small>{count} selected</small>
            </>
          ) : bending ? (
            <small>
              Drag a point to move it · drag a small + to add a bend · double-click a point to
              remove it · Alt for free placement
            </small>
          ) : (
            <small>
              Drag to move · Shift+click or drag a box to multi-select · Alt for free placement ·
              arrows nudge
            </small>
          )}
        </>
      )}
    </div>
  );
}
