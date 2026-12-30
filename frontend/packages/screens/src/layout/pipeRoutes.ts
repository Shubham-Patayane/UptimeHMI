import { defaultStyle, type Page, type PipePoint, type Widget } from "@uptimehmi/model/screens.ts";
import { newId } from "@uptimehmi/model/newId.ts";
import { fit, fitAround, within } from "./boxes.ts";

/** Pipes drawn on the canvas: the box around a route and the route inside it. */

export type PipeWidget = Extract<Widget, { kind: "pipe" }>;

// The box around a route in canvas coordinates, padded so a pipe is easy to select and move, and the route in it.
function routeBox(points: ReadonlyArray<PipePoint>, page: Pick<Page, "width" | "height">) {
  const pad = 12;
  const xs = points.map((p) => p[0]);
  const ys = points.map((p) => p[1]);
  const minX = Math.min(...xs) - pad;
  const minY = Math.min(...ys) - pad;
  const maxX = Math.max(...xs) + pad;
  const maxY = Math.max(...ys) + pad;
  // The padding of a pipe along the edge must not hang over it, unless the pipe itself was drawn outside.
  const drawn = {
    x: minX + pad,
    y: minY + pad,
    w: maxX - minX - 2 * pad,
    h: maxY - minY - 2 * pad,
  };
  const keep = within(page, drawn) ? fit : fitAround;
  const box = keep(page, { x: minX, y: minY, w: maxX - minX, h: maxY - minY });
  const local: PipePoint[] = points.map(([px, py]) => [
    Math.max(0, Math.min(box.w, Math.round(px - box.x))),
    Math.max(0, Math.min(box.h, Math.round(py - box.y))),
  ]);
  return { ...box, points: local };
}

/** The same pipe along another route, in canvas coordinates. */
export function reroute(
  pipe: PipeWidget,
  points: ReadonlyArray<PipePoint>,
  page: Pick<Page, "width" | "height">,
): PipeWidget {
  return { ...pipe, ...routeBox(points, page) };
}

export function createPipe(
  points: ReadonlyArray<PipePoint>,
  page: Pick<Page, "width" | "height">,
  layer: string,
): Widget {
  return {
    id: newId(),
    label: "Pipe",
    tag: "",
    kind: "pipe",
    layer,
    ...routeBox(points, page),
    style: { ...defaultStyle },
    stroke: 8,
    color: "",
    reverse: false,
  };
}
