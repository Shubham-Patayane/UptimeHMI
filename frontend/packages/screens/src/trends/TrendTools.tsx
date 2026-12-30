import { ChevronLeft, ChevronRight, ZoomOut } from "lucide-react";
import { panSpan, type Span } from "./trendMath.ts";

type Props = {
  span: Span;
  bounds: Span;
  zoomed: boolean;
  normal: boolean;
  onView: (next: Span) => void;
  onReset: () => void;
  onNormal: (normal: boolean) => void;
};

/** What the chart shows of its window: pan, zoom out and one scale for every line. */
export function TrendTools({ span, bounds, zoomed, normal, onView, onReset, onNormal }: Props) {
  return (
    <div className="toolbar pen-tools">
      <div className="row">
        <button
          type="button"
          className="btn"
          aria-label="Pan left"
          disabled={!zoomed || span.from <= bounds.from}
          onClick={() => onView(panSpan(span, bounds, -0.5))}
        >
          <ChevronLeft />
        </button>
        <button
          type="button"
          className="btn"
          aria-label="Pan right"
          disabled={!zoomed || span.to >= bounds.to}
          onClick={() => onView(panSpan(span, bounds, 0.5))}
        >
          <ChevronRight />
        </button>
        <button type="button" className="btn" disabled={!zoomed} onClick={onReset}>
          <ZoomOut />
          Reset zoom
        </button>
      </div>
      <label className="row">
        <input type="checkbox" checked={normal} onChange={(e) => onNormal(e.target.checked)} />
        Normalise 0–100%
      </label>
      <small className="pen-hint">
        Drag to zoom · Shift-drag to pan · Scroll to zoom at the cursor
      </small>
    </div>
  );
}
