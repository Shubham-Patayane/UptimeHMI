import { useState, type PointerEvent } from "react";
import type { Page, PipePoint, Widget } from "@uptimehmi/model/screens.ts";
import { boxesIn } from "@uptimehmi/screens/layout/arrange.ts";
import type { Box } from "@uptimehmi/screens/layout/boxes.ts";
import { followGesture, noGuides, type Gesture } from "./canvasGesture.ts";
import { additive, area, type Marquee } from "./marquee.ts";
import type { Pointer } from "./useEdgeScroll.ts";

export const boxOf = ({ x, y, w, h }: Box): Box => ({ x, y, w, h });
const sameBox = (a: Box, b: Box) => a.x === b.x && a.y === b.y && a.w === b.w && a.h === b.h;

type Options = {
  page: Page;
  chosen: ReadonlySet<string>;
  hidden: ReadonlySet<string>;
  locked: ReadonlySet<string>;
  /** Widgets that may be changed, and those of them that are chosen. */
  editable: readonly Widget[];
  active: readonly Widget[];
  local: (e: { clientX: number; clientY: number }) => PipePoint;
  pick: (ids: string[], primary?: string) => void;
  move: (boxes: ReadonlyMap<string, Box>) => void;
};

/** Moving and resizing widgets with the pointer, and the frame that chooses several of them. */
export function useCanvasGestures({
  page,
  chosen,
  hidden,
  locked,
  editable,
  active,
  local,
  pick,
  move,
}: Options) {
  const [gesture, setGesture] = useState<Gesture | null>(null);
  const [marquee, setMarquee] = useState<Marquee | null>(null);

  function begin(e: PointerEvent, widget: Widget, mode: Gesture["mode"]) {
    if (e.button !== 0 || locked.has(widget.layer)) return;
    e.stopPropagation();
    if (mode === "move" && additive(e)) {
      const rest = [...chosen].filter((id) => id !== widget.id);
      pick(chosen.has(widget.id) ? rest : [...rest, widget.id]);
      return;
    }
    e.currentTarget.setPointerCapture(e.pointerId);
    const keep = mode === "move" && chosen.has(widget.id) && active.length > 1;
    if (keep) pick([...chosen], widget.id);
    else pick([widget.id]);
    const start = new Map((keep ? active : [widget]).map((w) => [w.id, boxOf(w)]));
    setGesture({
      id: widget.id,
      mode,
      from: local(e),
      start,
      boxes: start,
      guides: noGuides,
      collapse: keep,
    });
  }

  function follow(e: Pointer) {
    if (!gesture) return;
    setGesture(followGesture({ gesture, at: local(e), free: e.altKey, page, hidden }));
  }

  function stretch(e: Pointer) {
    if (!marquee) return;
    const [x1, y1] = local(e);
    setMarquee({ ...marquee, x1, y1 });
  }

  function end() {
    if (!gesture) return;
    setGesture(null);
    const changed = new Map(
      [...gesture.boxes].filter(([id, box]) => !sameBox(box, gesture.start.get(id)!)),
    );
    if (changed.size) move(changed);
    else if (gesture.collapse) pick([gesture.id]);
  }

  function beginMarquee(e: PointerEvent) {
    const [x, y] = local(e);
    setMarquee({ x0: x, y0: y, x1: x, y1: y, add: additive(e) });
  }

  function finishMarquee() {
    if (!marquee) return;
    const box = area(marquee);
    setMarquee(null);
    if (box.w < 3 && box.h < 3) {
      if (!marquee.add) pick([]);
      return;
    }
    const hit = boxesIn(box, editable).map((w) => w.id);
    pick(marquee.add ? [...new Set([...chosen, ...hit])] : hit);
  }

  return {
    gesture,
    marquee,
    begin,
    follow,
    end,
    cancel: () => setGesture(null),
    beginMarquee,
    stretch,
    finishMarquee,
    cancelMarquee: () => setMarquee(null),
  };
}
