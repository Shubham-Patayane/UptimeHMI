import { useState } from "react";
import { grid, limits, type Page, type PipePoint, type Widget } from "@uptimehmi/model/screens.ts";
import { reroute, type PipeWidget } from "@uptimehmi/screens/layout/pipeRoutes.ts";
import { addBend, movePoint, removePoint, routeOf, tidy } from "./pipeRoute.ts";

type At = { clientX: number; clientY: number; altKey: boolean };
type Options = {
  /** The selected widget, when it may be edited. Anything but a pipe is ignored. */
  pipe: Widget | undefined;
  page: Page;
  local: (e: At) => PipePoint;
  onBend: (id: string, points: PipePoint[]) => void;
  /** Gives the keyboard back to the canvas. */
  onDone: () => void;
};
export type PipeBend = {
  /** The pipe to draw: along the dragged route while a point is dragged. */
  pipe: PipeWidget | undefined;
  route: PipePoint[];
  dragging: number | null;
  grab: (index: number) => void;
  /** Adds a bend after the point `after`, already held by the pointer. */
  grabMiddle: (after: number) => void;
  drag: (e: At) => void;
  drop: () => void;
  cancel: () => void;
  remove: (index: number) => void;
  nudge: (index: number, key: string, fine: boolean) => boolean;
};

const arrows: Record<string, [number, number]> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
};

/** Changes the route of the selected pipe point by point. Each change is one undo step. */
export function usePipeBend({ pipe: widget, page, local, onBend, onDone }: Options): PipeBend {
  const [held, setHeld] = useState<{ id: string; index: number; route: PipePoint[] } | null>(null);
  const saved = widget?.kind === "pipe" ? widget : undefined;
  const active = held && held.id === saved?.id ? held : null;
  const route = active?.route ?? (saved ? routeOf(saved) : []);

  function commit(next: PipePoint[]) {
    const clean = tidy(next);
    if (!saved || clean.length < 2) return;
    if (JSON.stringify(clean) !== JSON.stringify(routeOf(saved))) onBend(saved.id, clean);
  }

  return {
    pipe: saved && active ? reroute(saved, active.route, page) : saved,
    route,
    dragging: active?.index ?? null,
    grab: (index) => saved && setHeld({ id: saved.id, index, route }),
    grabMiddle: (after) =>
      saved && setHeld({ id: saved.id, index: after + 1, route: addBend(route, after) }),
    drag: (e) =>
      active && setHeld({ ...active, route: movePoint(route, active.index, local(e), e.altKey) }),
    drop: () => {
      setHeld(null);
      if (active) commit(active.route);
    },
    cancel: () => setHeld(null),
    remove: (index) => {
      commit(removePoint(route, index));
      onDone();
    },
    nudge: (index, key, fine) => {
      const way = arrows[key];
      if (!way) return false;
      const step = fine ? 1 : grid;
      const room = limits.outside;
      const [x, y] = route[index];
      const to: PipePoint = [
        Math.max(-room, Math.min(page.width + room, x + way[0] * step)),
        Math.max(-room, Math.min(page.height + room, y + way[1] * step)),
      ];
      commit(movePoint(route, index, to, true));
      return true;
    },
  };
}
