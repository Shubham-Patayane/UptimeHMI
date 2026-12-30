import type { MouseEvent, PointerEvent, ReactNode } from "react";
import type { Widget } from "@uptimehmi/model/screens.ts";
import type { Box } from "@uptimehmi/screens/layout/boxes.ts";
import { placement } from "@uptimehmi/screens/stage/Canvas.tsx";
import type { Gesture } from "./canvasGesture.ts";

type Props = {
  widget: Widget;
  /** Where to draw it: its own box, or the one it is being dragged to. */
  box: Box;
  selected: boolean;
  /** The widget that others align to, in a selection of several. */
  primary: boolean;
  locked: boolean;
  /** What the pointer is doing with this widget. */
  mode?: Gesture["mode"];
  /** Beside the page, where operators do not see it. */
  parked: boolean;
  resizable: boolean;
  onBegin: (e: PointerEvent, mode: Gesture["mode"]) => void;
  onFollow: (e: PointerEvent) => void;
  onEnd: () => void;
  onCancel: () => void;
  onMenu: (e: MouseEvent) => void;
  onFocus: () => void;
  onOpen: () => void;
  children: ReactNode;
};

/** A widget on the canvas, which can be selected, dragged and resized. */
export function CanvasItem({
  widget,
  box,
  selected,
  primary,
  locked,
  mode,
  parked,
  resizable,
  onBegin,
  onFollow,
  onEnd,
  onCancel,
  onMenu,
  onFocus,
  onOpen,
  children,
}: Props) {
  return (
    <div
      className="sb-card sb-item"
      data-kind={widget.kind}
      data-selected={selected}
      data-primary={primary}
      data-locked={locked}
      data-parked={parked}
      style={placement({ ...widget, ...box })}
      onPointerDown={(e) => onBegin(e, "move")}
      onPointerMove={onFollow}
      onPointerUp={onEnd}
      onPointerCancel={onCancel}
      onContextMenu={onMenu}
      onClick={onFocus}
      onDoubleClick={onOpen}
    >
      <div className="sb-item-body">{children}</div>
      {mode && (
        <span className="sb-size mono">
          {mode === "move" ? `${box.x}, ${box.y}` : `${box.w} × ${box.h}`}
        </span>
      )}
      {resizable && (
        <span
          className="sb-handle"
          aria-hidden="true"
          onPointerDown={(e) => onBegin(e, "resize")}
          onPointerMove={onFollow}
          onPointerUp={onEnd}
        />
      )}
    </div>
  );
}
