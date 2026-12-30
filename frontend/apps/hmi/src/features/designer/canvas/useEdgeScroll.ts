import { useEffect, useRef, type RefObject } from "react";

export type Pointer = { clientX: number; clientY: number; altKey: boolean };

const zone = 24;
const fastest = 14;

/** Pixels to scroll in one frame for a pointer at `at` in a view from `start` to `end`: 0 away from both edges. */
export function edgeSpeed(at: number, start: number, end: number): number {
  const over = at < start + zone ? at - start - zone : at > end - zone ? at - end + zone : 0;
  return Math.max(-fastest, Math.min(fastest, over / 4));
}

/** While dragging, holding the pointer at the edge of the workspace scrolls it, and the drag follows. */
export function useEdgeScroll(
  workspace: RefObject<HTMLElement | null>,
  active: boolean,
  follow: (pointer: Pointer) => void,
) {
  const latest = useRef(follow);
  useEffect(() => {
    latest.current = follow;
  });
  useEffect(() => {
    if (!active) return;
    let pointer: Pointer | null = null;
    const track = ({ clientX, clientY, altKey }: PointerEvent) => {
      pointer = { clientX, clientY, altKey };
    };
    const step = () => {
      frame = requestAnimationFrame(step);
      const space = workspace.current;
      if (!pointer || !space) return;
      const view = space.getBoundingClientRect();
      const { scrollLeft, scrollTop } = space;
      space.scrollLeft += edgeSpeed(pointer.clientX, view.left, view.right);
      space.scrollTop += edgeSpeed(pointer.clientY, view.top, view.bottom);
      if (space.scrollLeft !== scrollLeft || space.scrollTop !== scrollTop) latest.current(pointer);
    };
    let frame = requestAnimationFrame(step);
    window.addEventListener("pointermove", track);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("pointermove", track);
    };
  }, [workspace, active]);
}
