import { useRef, type MouseEvent, type PointerEvent } from "react";
import { canAddBend, middle } from "./pipeRoute.ts";
import type { PipeBend } from "./usePipeBend.ts";

type Props = {
  size: { width: number; height: number };
  scale: number;
  bend: PipeBend;
  onMenu: (e: MouseEvent) => void;
};

/** Handles on the selected pipe: one on every point, and a small + on every segment that adds a bend. */
export function PipeHandles({ size, scale, bend, onMenu }: Props) {
  const { route, dragging } = bend;
  // While the overlay holds the pointer it also gets the double-click, so it needs to know which point was hit.
  const hit = useRef<number | null>(null);
  const px = (value: number) => value / scale;
  const hold = (e: PointerEvent<SVGCircleElement>, point: number | null, grab: () => void) => {
    if (e.button !== 0) return;
    hit.current = point;
    e.stopPropagation();
    // The overlay outlives the handle: a + turns into a point while it is dragged.
    e.currentTarget.ownerSVGElement!.setPointerCapture(e.pointerId);
    grab();
  };
  return (
    <svg
      className="sb-draw-overlay sb-pipe-handles"
      viewBox={`0 0 ${size.width} ${size.height}`}
      onPointerMove={bend.drag}
      onPointerUp={bend.drop}
      onPointerCancel={bend.cancel}
      onDoubleClick={() => {
        if (hit.current !== null) bend.remove(hit.current);
      }}
      onContextMenu={onMenu}
    >
      {dragging === null &&
        canAddBend(route) &&
        route.slice(1).map((to, i) => {
          const from = route[i];
          // No room for a + between two points that are close together.
          if (Math.hypot(to[0] - from[0], to[1] - from[1]) < px(36)) return null;
          const [x, y] = middle(from, to);
          return (
            <g key={i}>
              <circle
                className="sb-add-bend"
                cx={x}
                cy={y}
                r={px(5.5)}
                strokeWidth={px(1.5)}
                onPointerDown={(e) => hold(e, null, () => bend.grabMiddle(i))}
              >
                <title>Drag to add a bend</title>
              </circle>
              <path
                d={`M ${x - px(3)} ${y} h ${px(6)} M ${x} ${y - px(3)} v ${px(6)}`}
                strokeWidth={px(1.5)}
              />
            </g>
          );
        })}
      {route.map(([x, y], i) => (
        <circle
          key={i}
          cx={x}
          cy={y}
          r={px(6.5)}
          strokeWidth={px(2.5)}
          role="button"
          tabIndex={0}
          aria-label={`Pipe point ${i + 1} of ${route.length}`}
          onPointerDown={(e) => hold(e, i, () => bend.grab(i))}
          onKeyDown={(e) => {
            const removes = e.key === "Delete" || e.key === "Backspace";
            if (removes) bend.remove(i);
            else if (e.ctrlKey || e.metaKey || !bend.nudge(i, e.key, e.shiftKey)) return;
            e.preventDefault();
          }}
        />
      ))}
    </svg>
  );
}
