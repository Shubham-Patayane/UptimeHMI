import { limits, type Page, type PipePoint, type Widget } from "@uptimehmi/model/screens.ts";
import { newId } from "@uptimehmi/model/newId.ts";
import { fit, fitAround, within, type Box, type Size } from "./boxes.ts";

// Pipe points are box-relative, so a resized pipe scales its route to stay inside the box.
export function reshape(widget: Widget, box: Box): Widget {
  if (widget.kind !== "pipe" || (box.w === widget.w && box.h === widget.h))
    return { ...widget, ...box };
  const points = widget.points.map(([x, y]): PipePoint => [
    Math.min(box.w, Math.round((x * box.w) / widget.w)),
    Math.min(box.h, Math.round((y * box.h) / widget.h)),
  ]);
  return { ...widget, ...box, points };
}

// Copies get fresh ids and an offset; only as many as the page limit still allows. Copies of widgets that were on
// their own page (`from`) land on this one; copies of parked widgets stay parked.
export function cloneWidgets(
  items: ReadonlyArray<Widget>,
  page: Page,
  from: Size = page,
  offset = 20,
): Widget[] {
  return items.slice(0, Math.max(0, limits.widgets - page.widgets.length)).map((w) => {
    const keep = within(from, w) ? fit : fitAround;
    return reshape({ ...w, id: newId() }, keep(page, { ...w, x: w.x + offset, y: w.y + offset }));
  });
}

// A drop targets a gap in the original list, not the index after removal.
export function insertAt<T>(items: T[], item: T, gap: number) {
  const from = items.indexOf(item);
  const next = items.slice();
  if (from !== -1) next.splice(from, 1);
  next.splice(from !== -1 && from < gap ? gap - 1 : gap, 0, item);
  return next;
}
