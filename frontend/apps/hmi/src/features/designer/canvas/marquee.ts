import type { Box } from "@uptimehmi/screens/layout/boxes.ts";

/** The box a user drags open to select widgets; `add` keeps what was selected. */
export type Marquee = { x0: number; y0: number; x1: number; y1: number; add: boolean };

export const area = (m: Marquee): Box => ({
  x: Math.min(m.x0, m.x1),
  y: Math.min(m.y0, m.y1),
  w: Math.abs(m.x1 - m.x0),
  h: Math.abs(m.y1 - m.y0),
});

export const additive = (e: { shiftKey: boolean; ctrlKey: boolean; metaKey: boolean }) =>
  e.shiftKey || e.ctrlKey || e.metaKey;
