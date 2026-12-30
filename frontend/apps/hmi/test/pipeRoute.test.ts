import { expect, test } from "vitest";
import { limits, type PipePoint } from "@uptimehmi/model/screens.ts";
import { createPipe, reroute, type PipeWidget } from "@uptimehmi/screens/layout/pipeRoutes.ts";
import {
  addBend,
  canAddBend,
  movePoint,
  removePoint,
  routeOf,
  tidy,
} from "../src/features/designer/canvas/pipeRoute.ts";

const page = { width: 800, height: 600 };
const route: PipePoint[] = [
  [100, 100],
  [300, 100],
  [300, 300],
];
const pipe = createPipe(route, page, "base") as PipeWidget;

test("a pipe drawn again along its own route stays the same", () => {
  expect(routeOf(pipe)).toEqual(route);
  expect(reroute(pipe, route, page)).toEqual(pipe);
});

test("a new route grows the box and keeps everything else", () => {
  const styled = { ...pipe, label: "Feed", tag: "flow", stroke: 14, color: "#ff0000" };
  const next = reroute(styled, [...route, [500, 300]], page);
  expect(routeOf(next).at(-1)).toEqual([500, 300]);
  expect(next).toMatchObject({ id: pipe.id, label: "Feed", tag: "flow", stroke: 14 });
  expect(next.w).toBeGreaterThan(pipe.w);
  for (const [x, y] of next.points) {
    expect(x >= 0 && x <= next.w && y >= 0 && y <= next.h).toBe(true);
  }
});

test("a dragged point lines up with the point beside it, or stays free", () => {
  expect(movePoint(route, 2, [303, 398], false)[2]).toEqual([300, 400]);
  expect(movePoint(route, 2, [303, 398], true)[2]).toEqual([303, 398]);
  // A neighbour that is off the grid still gives a straight segment.
  const off: PipePoint[] = [[103, 57], [300, 57]]; // prettier-ignore
  expect(movePoint(off, 1, [400, 59], false)[1]).toEqual([400, 57]);
});

test("bends are added and points removed, but two always stay", () => {
  expect(addBend(route, 0)).toEqual([[100, 100], [200, 100], [300, 100], [300, 300]]); // prettier-ignore
  expect(removePoint(route, 1)).toEqual([route[0], route[2]]);
  expect(removePoint(route.slice(0, 2), 0)).toHaveLength(2);
  expect(tidy([route[0], route[0], route[1]])).toEqual([route[0], route[1]]);
  expect(canAddBend(Array.from({ length: limits.pipePoints }, () => route[0]))).toBe(false);
});
