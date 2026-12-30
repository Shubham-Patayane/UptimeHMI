import { grid } from "@uptimehmi/model/screens.ts";
import { overlaps, type Box } from "./boxes.ts";

/** Lining boxes up: the grid, common edges, equal gaps and what a selection frame touches. */

export const snap = (value: number) => Math.round(value / grid) * grid;

export type Edge = "left" | "center" | "right" | "top" | "middle" | "bottom";

export function bounds(boxes: ReadonlyArray<Box>): Box {
  const x = Math.min(...boxes.map((b) => b.x));
  const y = Math.min(...boxes.map((b) => b.y));
  return {
    x,
    y,
    w: Math.max(...boxes.map((b) => b.x + b.w)) - x,
    h: Math.max(...boxes.map((b) => b.y + b.h)) - y,
  };
}

// Align to the edge or center line of the boxes' combined bounds.
export function alignBoxes(boxes: ReadonlyArray<Box>, edge: Edge): Box[] {
  const all = bounds(boxes);
  return boxes.map((b) => {
    switch (edge) {
      case "left":
        return { ...b, x: all.x };
      case "center":
        return { ...b, x: Math.round(all.x + (all.w - b.w) / 2) };
      case "right":
        return { ...b, x: all.x + all.w - b.w };
      case "top":
        return { ...b, y: all.y };
      case "middle":
        return { ...b, y: Math.round(all.y + (all.h - b.h) / 2) };
      case "bottom":
        return { ...b, y: all.y + all.h - b.h };
    }
  });
}

// Equal gaps between neighbours; the outermost boxes stay put. Result keeps input order.
export function distributeBoxes(boxes: ReadonlyArray<Box>, axis: "x" | "y"): Box[] {
  if (boxes.length < 3) return boxes.slice();
  const size = axis === "x" ? "w" : "h";
  const order = boxes.map((_, i) => i).sort((a, b) => boxes[a][axis] - boxes[b][axis]);
  const all = bounds(boxes);
  const gap = (all[size] - boxes.reduce((sum, b) => sum + b[size], 0)) / (boxes.length - 1);
  const next = boxes.slice();
  let at = all[axis];
  for (const i of order) {
    next[i] = { ...boxes[i], [axis]: Math.round(at) };
    at += boxes[i][size] + gap;
  }
  return next;
}
export type Arrange = Edge | "x" | "y" | "w" | "h";

// Distribute along x/y, match w/h to the reference box, or align to an edge.
export function arrangeBoxes(boxes: ReadonlyArray<Box>, op: Arrange, ref: Box): Box[] {
  if (op === "x" || op === "y") return distributeBoxes(boxes, op);
  if (op === "w" || op === "h") return boxes.map((b) => ({ ...b, [op]: ref[op] }));
  return alignBoxes(boxes, op);
}

// Marquee hit test: any overlap counts, so thin pipes are easy to catch.
export function boxesIn<T extends Box>(area: Box, boxes: ReadonlyArray<T>): T[] {
  return boxes.filter((b) => overlaps(area, b));
}

// Shift a box onto the nearest edge or center line of another box within `reach` pixels on each axis.
export function alignGuides(box: Box, others: ReadonlyArray<Box>, reach = 4) {
  const snapAxis = (pos: number, size: number, lines: number[]) => {
    let best = reach + 1;
    let shift = 0;
    for (const line of lines) {
      for (const edge of [pos, pos + size / 2, pos + size]) {
        const d = line - edge;
        if (Math.abs(d) < Math.abs(best)) {
          best = d;
          shift = Math.round(d);
        }
      }
    }
    const at = pos + shift;
    return {
      shift,
      hits: lines.filter((l) => [at, at + size / 2, at + size].some((e) => Math.abs(l - e) <= 0.5)),
    };
  };
  const x = snapAxis(
    box.x,
    box.w,
    others.flatMap((o) => [o.x, o.x + o.w / 2, o.x + o.w]),
  );
  const y = snapAxis(
    box.y,
    box.h,
    others.flatMap((o) => [o.y, o.y + o.h / 2, o.y + o.h]),
  );
  return {
    dx: x.shift,
    dy: y.shift,
    vertical: [...new Set(x.hits)],
    horizontal: [...new Set(y.hits)],
  };
}
