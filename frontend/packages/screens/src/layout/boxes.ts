import { limits } from "@uptimehmi/model/screens.ts";

export type Box = { x: number; y: number; w: number; h: number };
export type Size = { width: number; height: number };
export type Spot = { x: number; y: number };

const between = (value: number, low: number, high: number) =>
  Math.max(low, Math.min(Math.round(value), high));

export const overlaps = (a: Box, b: Box) =>
  a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

/** Keep a box on the page: shrink it to fit first, then slide it inside. */
export function fit(page: Size, box: Box): Box {
  const w = between(box.w, limits.minSize, page.width);
  const h = between(box.h, limits.minSize, page.height);
  return { w, h, x: between(box.x, 0, page.width - w), y: between(box.y, 0, page.height - h) };
}

/** Keep a box in the work area: the page and the room around it, where widgets can be parked. */
export function fitAround(page: Size, box: Box): Box {
  const room = limits.outside;
  const w = between(box.w, limits.minSize, page.width + 2 * room);
  const h = between(box.h, limits.minSize, page.height + 2 * room);
  return {
    w,
    h,
    x: between(box.x, -room, page.width + room - w),
    y: between(box.y, -room, page.height + room - h),
  };
}

/** The whole box is on the page. */
export const within = (page: Size, box: Box) =>
  box.x >= 0 && box.y >= 0 && box.x + box.w <= page.width && box.y + box.h <= page.height;

/** Some of the box is on the page. Operators never get the widgets for which this is false. */
export const onPage = (page: Size, box: Box) =>
  overlaps(box, { x: 0, y: 0, w: page.width, h: page.height });

/** Place a new box on the page, or in the room around it when the chosen spot is there. */
export function placeAt(page: Size, box: Box, at?: Spot): Box {
  const outside = at && (at.x < 0 || at.y < 0 || at.x > page.width || at.y > page.height);
  return outside ? fitAround(page, box) : fit(page, box);
}

/** Resize the page: its own widgets stay on it, and parked ones stay beside the same edge. */
export function refit(from: Size, to: Size, box: Box): Box {
  if (within(from, box)) return fit(to, box);
  const right = box.x + box.w > from.width ? to.width - from.width : 0;
  const below = box.y + box.h > from.height ? to.height - from.height : 0;
  return fitAround(to, { ...box, x: box.x + right, y: box.y + below });
}
