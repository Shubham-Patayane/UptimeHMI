import { grid, type Page, type Widget } from "@uptimehmi/model/screens.ts";
import { bounds } from "@uptimehmi/screens/layout/arrange.ts";
import type { Box } from "@uptimehmi/screens/layout/boxes.ts";
import { clampShift } from "./canvasPointer.ts";
import { boxOf } from "./useCanvasGestures.ts";

type Options = {
  key: string;
  /** One pixel instead of one grid step. */
  fine: boolean;
  active: readonly Widget[];
  page: Page;
  move: (boxes: ReadonlyMap<string, Box>) => void;
};

/** Moves the chosen widgets with an arrow key. False when the key is not for them. */
export function nudged({ key, fine, active, page, move }: Options) {
  if (!active.length) return false;
  const step = fine ? 1 : grid;
  const delta = {
    ArrowLeft: [-step, 0],
    ArrowRight: [step, 0],
    ArrowUp: [0, -step],
    ArrowDown: [0, step],
  }[key];
  if (!delta) return false;
  const [dx, dy] = clampShift(bounds(active), delta[0], delta[1], page);
  if (dx || dy) move(new Map(active.map((w) => [w.id, { ...boxOf(w), x: w.x + dx, y: w.y + dy }])));
  return true;
}
