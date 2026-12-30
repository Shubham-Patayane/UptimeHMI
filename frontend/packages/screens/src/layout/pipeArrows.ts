import type { PipePoint } from "@uptimehmi/model/screens.ts";

/** An arrow head in the middle of every run that has room for one, pointing the way the flow goes. */
export function pipeArrows(points: PipePoint[], stroke: number, reverse: boolean): string {
  const size = 4 + stroke * 0.9;
  const heads: string[] = [];
  for (let i = 1; i < points.length; i++) {
    const [from, to] = reverse ? [points[i], points[i - 1]] : [points[i - 1], points[i]];
    const length = Math.hypot(to[0] - from[0], to[1] - from[1]);
    if (length < size * 5) continue;
    const ux = (to[0] - from[0]) / length;
    const uy = (to[1] - from[1]) / length;
    const x = (from[0] + to[0]) / 2;
    const y = (from[1] + to[1]) / 2;
    const at = (along: number, across: number) =>
      `${(x + ux * along - uy * across).toFixed(1)} ${(y + uy * along + ux * across).toFixed(1)}`;
    heads.push(`M${at(size, 0)}L${at(-size * 0.7, size)}L${at(-size * 0.7, -size)}Z`);
  }
  return heads.join("");
}
