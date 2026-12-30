import { useState, type MouseEvent } from "react";
import type { PipePoint, Widget } from "@uptimehmi/model/screens.ts";

/** Where the menu is on the window and on the page, and whether a widget was under the pointer. */
type Menu = { x: number; y: number; at: { x: number; y: number }; widget: boolean };
type Options = {
  /** Something is being drawn or dragged. */
  busy: boolean;
  chosen: ReadonlySet<string>;
  local: (e: { clientX: number; clientY: number }) => PipePoint;
  pick: (ids: string[]) => void;
  onClose: () => void;
};

/** The right-click menu of the canvas. */
export function useCanvasMenu({ busy, chosen, local, pick, onClose }: Options) {
  const [menu, setMenu] = useState<Menu | null>(null);

  function open(e: MouseEvent, widget?: Widget) {
    e.preventDefault();
    e.stopPropagation();
    if (busy) return;
    if (widget && !chosen.has(widget.id)) pick([widget.id]);
    const [x, y] = local(e);
    setMenu({
      x: e.clientX,
      y: e.clientY,
      at: { x: Math.round(x), y: Math.round(y) },
      widget: !!widget,
    });
  }

  function close() {
    setMenu(null);
    onClose();
  }

  return { menu, open, close };
}
