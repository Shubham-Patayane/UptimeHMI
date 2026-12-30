import { grid, limits, type Page, type PipePoint, type Widget } from "@uptimehmi/model/screens.ts";
import { stacked } from "@uptimehmi/screens/stage/Canvas.tsx";
import type { Box } from "@uptimehmi/screens/layout/boxes.ts";
import { alignGuides, bounds, snap } from "@uptimehmi/screens/layout/arrange.ts";
import { clampShift } from "./canvasPointer.ts";

export type Guides = { vertical: number[]; horizontal: number[] };
export type Gesture = {
  id: string;
  mode: "move" | "resize";
  /** Where on the page it began, so that scrolling meanwhile moves the widget too. */
  from: PipePoint;
  start: ReadonlyMap<string, Box>;
  boxes: ReadonlyMap<string, Box>;
  guides: Guides;
  collapse: boolean;
};

/** The page edges, as things to line up with. */
const edges = (page: Page): Box[] => [
  { x: 0, y: 0, w: 0, h: 0 },
  { x: page.width, y: page.height, w: 0, h: 0 },
];

export const noGuides: Guides = { vertical: [], horizontal: [] };

export function followGesture({
  gesture,
  at,
  free,
  page,
  hidden,
}: {
  gesture: Gesture;
  /** Where the pointer is now, on the page. */
  at: PipePoint;
  /** Without the grid and guides. */
  free: boolean;
  page: Page;
  hidden: ReadonlySet<string>;
}): Gesture {
  const step = (value: number) => (free ? Math.round(value) : snap(value));
  // A page edge is not always on the grid, so a widget being resized stops at it as well.
  const stop = (value: number, edge: number) =>
    !free && Math.abs(value - edge) <= grid / 2 ? edge : step(value);
  const dx = at[0] - gesture.from[0];
  const dy = at[1] - gesture.from[1];
  const start = gesture.start.get(gesture.id)!;
  if (gesture.mode === "resize") {
    const room = limits.outside;
    const w = Math.max(
      limits.minSize,
      Math.min(page.width + room - start.x, stop(start.x + start.w + dx, page.width) - start.x),
    );
    const h = Math.max(
      limits.minSize,
      Math.min(page.height + room - start.y, stop(start.y + start.h + dy, page.height) - start.y),
    );
    return { ...gesture, boxes: new Map([[gesture.id, { ...start, w, h }]]) };
  }
  const all = bounds([...gesture.start.values()]);
  const [gx, gy] = clampShift(
    all,
    step(start.x + dx) - start.x,
    step(start.y + dy) - start.y,
    page,
  );
  const others = stacked(page, (layer) => !hidden.has(layer.id)).filter(
    (widget: Widget) => !gesture.start.has(widget.id),
  );
  const guides = alignGuides(
    { ...all, x: all.x + gx, y: all.y + gy },
    [...others, ...edges(page)],
    free ? 0 : 4,
  );
  const [mx, my] = clampShift(all, gx + guides.dx, gy + guides.dy, page);
  const boxes = new Map(
    [...gesture.start].map(([id, box]) => [id, { ...box, x: box.x + mx, y: box.y + my }]),
  );
  return { ...gesture, boxes, guides };
}
