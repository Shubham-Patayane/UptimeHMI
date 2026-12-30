import { grid, limits, type PipePoint } from "@uptimehmi/model/screens.ts";
import type { PipeWidget } from "@uptimehmi/screens/layout/pipeRoutes.ts";
import { snap } from "@uptimehmi/screens/layout/arrange.ts";

/** The points of a pipe on the canvas; the pipe itself keeps them relative to its box. */
export const routeOf = (pipe: PipeWidget): PipePoint[] =>
  pipe.points.map(([x, y]) => [x + pipe.x, y + pipe.y]);

export const middle = (a: PipePoint, b: PipePoint): PipePoint => [
  Math.round((a[0] + b[0]) / 2),
  Math.round((a[1] + b[1]) / 2),
];

export const canAddBend = (route: readonly PipePoint[]) => route.length < limits.pipePoints;
const canRemovePoint = (route: readonly PipePoint[]) => route.length > 2;

/** Adds a point in the middle of the segment that starts at `after`. */
export const addBend = (route: readonly PipePoint[], after: number): PipePoint[] => [
  ...route.slice(0, after + 1),
  middle(route[after], route[after + 1]),
  ...route.slice(after + 1),
];

export const removePoint = (route: readonly PipePoint[], index: number): PipePoint[] =>
  canRemovePoint(route) ? route.filter((_, i) => i !== index) : [...route];

/** Moves a point. Near a neighbour's row or column it lines up with it, which keeps segments straight, else it
 * goes to the grid. `free` leaves it where it is. */
export function movePoint(
  route: readonly PipePoint[],
  index: number,
  to: PipePoint,
  free: boolean,
): PipePoint[] {
  const beside = [route[index - 1], route[index + 1]].filter(Boolean);
  const settle = (value: number, axis: 0 | 1) => {
    if (free) return Math.round(value);
    const near = beside
      .map((point) => point[axis])
      .sort((a, b) => Math.abs(a - value) - Math.abs(b - value))[0];
    return Math.abs(near - value) <= grid / 2 ? near : snap(value);
  };
  return route.map((point, i) => (i === index ? [settle(to[0], 0), settle(to[1], 1)] : point));
}

/** Without points that lie on the one before them, as after dragging a point onto its neighbour. */
export function tidy(route: readonly PipePoint[]): PipePoint[] {
  return route.filter((p, i) => !i || p[0] !== route[i - 1][0] || p[1] !== route[i - 1][1]);
}
