import { limits, type PipePoint } from "@uptimehmi/model/screens.ts";
import type { Box, Size } from "@uptimehmi/screens/layout/boxes.ts";
import { snap } from "@uptimehmi/screens/layout/arrange.ts";

const inRoom = (at: number, size: number) =>
  Math.max(-limits.outside, Math.min(size + limits.outside, at));

/** Where the pointer is on the page, or in the room around it. */
export function canvasLocal(
  event: { clientX: number; clientY: number },
  surface: DOMRect,
  page: { width: number; height: number },
  scale: number,
): PipePoint {
  return [
    inRoom((event.clientX - surface.left) / scale, page.width),
    inRoom((event.clientY - surface.top) / scale, page.height),
  ];
}

export function canvasPoint(
  event: { clientX: number; clientY: number; altKey: boolean },
  surface: DOMRect,
  page: { width: number; height: number },
  scale: number,
  prev?: PipePoint,
): PipePoint {
  let [x, y] = canvasLocal(event, surface, page, scale);
  x = event.altKey ? Math.round(x) : snap(x);
  y = event.altKey ? Math.round(y) : snap(y);
  // Snap to 90-degree horizontal/vertical segments unless Alt is held.
  if (prev && !event.altKey) {
    if (Math.abs(x - prev[0]) >= Math.abs(y - prev[1])) y = prev[1];
    else x = prev[0];
  }
  return [x, y];
}

/** How far boxes can move before they leave the room around the page. */
export function clampShift(all: Box, dx: number, dy: number, page: Size) {
  const room = limits.outside;
  return [
    Math.max(-room - all.x, Math.min(page.width + room - all.x - all.w, dx)),
    Math.max(-room - all.y, Math.min(page.height + room - all.y - all.h, dy)),
  ];
}
