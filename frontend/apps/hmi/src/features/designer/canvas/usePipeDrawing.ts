import { useState } from "react";
import { limits, type PipePoint } from "@uptimehmi/model/screens.ts";

/** Drawing a new pipe point by point. `drawing` is null while no pipe is drawn. */
export function usePipeDrawing(addPipe: (points: PipePoint[]) => void) {
  const [drawing, setDrawing] = useState<PipePoint[] | null>(null);
  const [cursor, setCursor] = useState<PipePoint | null>(null);

  function cancel() {
    setDrawing(null);
    setCursor(null);
  }

  function finish(points = drawing) {
    if (points && points.length >= 2) addPipe(points);
    cancel();
  }

  function addPoint(point: PipePoint) {
    if (!drawing) return;
    const last = drawing.at(-1);
    if (last && last[0] === point[0] && last[1] === point[1]) return;
    const next = [...drawing, point];
    if (next.length >= limits.pipePoints) finish(next);
    else setDrawing(next);
  }

  return { drawing, cursor, setCursor, start: () => setDrawing([]), cancel, finish, addPoint };
}
