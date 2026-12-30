import type { RefObject } from "react";
import { CircleCheck, MousePointer2, TriangleAlert } from "lucide-react";
import { limits, type Page } from "@uptimehmi/model/screens.ts";
import { onPage } from "@uptimehmi/screens/layout/boxes.ts";
import type { Box } from "@uptimehmi/screens/layout/boxes.ts";
import { bounds } from "@uptimehmi/screens/layout/arrange.ts";

type Props = {
  page: Page;
  picked: readonly Box[];
  scale: number;
  issues: number;
  /** The canvas writes the pointer position here itself, so that moving never re-renders. */
  pointer: RefObject<HTMLSpanElement | null>;
};

/** The bar below the canvas: pointer, selection, issues, widget count, size and zoom. */
export function CanvasStatus({ page, picked, scale, issues, pointer }: Props) {
  const parked = page.widgets.filter((widget) => !onPage(page, widget)).length;
  const span = picked.length ? bounds([...picked]) : null;
  const Mark = issues ? TriangleAlert : CircleCheck;
  return (
    <div className="sb-statusbar mono" aria-label="Canvas status">
      <span title="Pointer position">
        <MousePointer2 size={12} aria-hidden="true" />
        <span ref={pointer}>–</span>
      </span>
      <span title="Selection">
        {span
          ? `${picked.length > 1 ? `${picked.length} · ` : ""}${span.x}, ${span.y} · ${span.w} × ${span.h}`
          : "No selection"}
      </span>
      <span
        role="status"
        data-issues={issues > 0}
        title={issues ? "Open the list beside Save" : "Nothing stops this layout from saving"}
      >
        <Mark size={12} aria-hidden="true" />
        {issues ? `${issues} issue${issues === 1 ? "" : "s"}` : "No issues"}
      </span>
      <span title="Widgets on this surface">
        {page.widgets.length}/{limits.widgets} widgets
      </span>
      {parked > 0 && (
        <span title="Widgets beside the page, which operators do not see">{parked} off page</span>
      )}
      <span>
        {page.width} × {page.height}
      </span>
      <span title="Zoom">{Math.round(scale * 100)}%</span>
    </div>
  );
}
