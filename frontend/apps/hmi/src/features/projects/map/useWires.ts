import { useLayoutEffect, useRef, useState } from "react";
import type { Wire } from "./mapParts.ts";

type DrawnWire = Wire & { d: string };
type Box = { left: number; right: number; top: number; height: number };

/** A soft curve from the right side of one box to the left side of the next. */
export function wirePath(from: Box, to: Box, origin: { left: number; top: number }) {
  const middle = (box: Box) => box.top - origin.top + box.height / 2;
  const x1 = from.right - origin.left;
  const x2 = to.left - origin.left;
  const half = (x1 + x2) / 2;
  return `M${x1} ${middle(from)}C${half} ${middle(from)} ${half} ${middle(to)} ${x2} ${middle(to)}`;
}

/** Draws the lines between the boxes marked with `data-part`, again whenever the map changes size. */
export function useWires(wires: Wire[]) {
  const box = useRef<HTMLElement>(null);
  const [drawn, setDrawn] = useState<DrawnWire[]>([]);
  useLayoutEffect(() => {
    const map = box.current;
    if (!map) return;
    const draw = () => {
      const origin = map.getBoundingClientRect();
      const parts = new Map(
        [...map.querySelectorAll<HTMLElement>("[data-part]")].map((part) => [
          part.dataset.part,
          part.getBoundingClientRect(),
        ]),
      );
      setDrawn(
        wires.flatMap((wire) => {
          const from = parts.get(wire.from);
          const to = parts.get(wire.to);
          return from && to ? [{ ...wire, d: wirePath(from, to, origin) }] : [];
        }),
      );
    };
    draw();
    const seen = new ResizeObserver(draw);
    seen.observe(map);
    return () => seen.disconnect();
  }, [wires]);
  return { box, drawn };
}
