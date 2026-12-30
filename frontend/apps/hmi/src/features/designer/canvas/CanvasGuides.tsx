import { limits } from "@uptimehmi/model/screens.ts";
import type { Box } from "@uptimehmi/screens/layout/boxes.ts";
import type { Guides } from "./canvasGesture.ts";

type Props = { size: { width: number; height: number }; guides: Guides; band: Box | null };

/** Lines that show what a dragged widget lines up with, and the box that selects widgets. */
export function CanvasGuides({ size, guides, band }: Props) {
  if (!band && !guides.vertical.length && !guides.horizontal.length) return null;
  const room = limits.outside;
  return (
    <svg className="sb-guides" viewBox={`0 0 ${size.width} ${size.height}`}>
      {guides.vertical.map((x) => (
        <line key={`v${x}`} x1={x} y1={-room} x2={x} y2={size.height + room} />
      ))}
      {guides.horizontal.map((y) => (
        <line key={`h${y}`} x1={-room} y1={y} x2={size.width + room} y2={y} />
      ))}
      {band && <rect className="sb-marquee" x={band.x} y={band.y} width={band.w} height={band.h} />}
    </svg>
  );
}
