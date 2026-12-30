import type { Kind, ReflowDevice, Widget } from "@uptimehmi/model/screens.ts";
import { splitDrawings } from "./drawings.ts";

// Below `desktop` (or the page's own width, if narrower) a reflow page restacks; below `tablet` it is a phone.
export const reflowBreakpoints = { tablet: 600, desktop: 1024 } as const;
// Grid units per device: an ordinary widget spans 2 (two per row on a tablet, one on a phone), a small control 1.
export const reflowColumns: Record<ReflowDevice, number> = { tablet: 4, phone: 2 };
export const flowGap = 12;
export const flowPad = 12;
// Side padding inside a frame group, so its children line up inside the frame's border.
export const groupInset = 12;
const touchHeight = 44;

// A line only makes sense where it was drawn; restacked it would float alone.
const hiddenKinds: readonly Kind[] = ["separator"];
// Drawings keep their proportions across the full width, up to 1.5 times their designed height.
const drawingKinds: readonly Kind[] = ["diagram", "svg", "image", "camera", "embed"];
const chartKinds: readonly Kind[] = ["trend", "barchart", "table", "alarmlist"];
const smallKinds: readonly Kind[] = ["nav", "button", "clock", "led"];

export type FlowItem = {
  widget: Widget;
  cols: number;
  width: number;
  height: number;
  children?: FlowItem[];
  /** Widgets joined by pipes, drawn together as one picture. `widget` then only holds the place and size of it. */
  drawing?: Widget[];
};

export function reflowDevice(room: number, pageWidth: number): ReflowDevice | null {
  if (!room || room >= Math.min(reflowBreakpoints.desktop, pageWidth)) return null;
  return room >= reflowBreakpoints.tablet ? "tablet" : "phone";
}

const middle = (w: Widget) => w.y + w.h / 2;
const spans = (w: Widget, at: number) => at >= w.y && at <= w.y + w.h;

// Top to bottom, then left to right. A row starts at the highest remaining widget and takes every widget whose vertical
// centre lies within it (or that it centres within), so a column of cards beside a tall drawing follows the drawing.
export function readingOrder(widgets: readonly Widget[]): Widget[] {
  let rest = [...widgets].sort((a, b) => a.y - b.y || a.x - b.x);
  const order: Widget[] = [];
  while (rest.length) {
    const seed = rest[0];
    const row = rest.filter((w) => w === seed || spans(seed, middle(w)) || spans(w, middle(seed)));
    order.push(...row.sort((a, b) => a.x - b.x || a.y - b.y));
    rest = rest.filter((w) => !row.includes(w));
  }
  return order;
}

const isSmall = ({ kind, w, h }: Widget) => smallKinds.includes(kind) && w <= 220 && h <= 80;

// Small controls drawn in one row or column, such as a list of lamps, stay together after the first of them, even
// when taller cards beside them come in between.
function keepTogether(order: readonly Widget[]): Widget[] {
  let rest = [...order];
  const result: Widget[] = [];
  while (rest.length) {
    const group = new Set([rest[0]]);
    if (isSmall(rest[0]))
      for (const from of group)
        for (const to of rest)
          if (to.kind === from.kind && isSmall(to) && (to.x === from.x || to.y === from.y))
            group.add(to);
    result.push(...group);
    rest = rest.filter((w) => !group.has(w));
  }
  return result;
}

const inside = (frame: Widget, w: Widget) =>
  w !== frame &&
  w.w * w.h < frame.w * frame.h &&
  w.x + w.w / 2 >= frame.x &&
  w.x + w.w / 2 <= frame.x + frame.w &&
  spans(frame, middle(w));

function span(widget: Widget, columns: number, pageWidth: number): number {
  const { kind } = widget;
  if (
    widget.style?.span === "full" ||
    drawingKinds.includes(kind) ||
    chartKinds.includes(kind) ||
    widget.w >= pageWidth * 0.6
  ) {
    return columns;
  }
  return isSmall(widget) ? 1 : Math.min(2, columns);
}

function heightOf(widget: Widget, width: number): number {
  const { kind, w, h } = widget;
  if (drawingKinds.includes(kind) || kind === "component")
    return Math.round(Math.max(touchHeight, Math.min((width * h) / w, h * 1.5)));
  if (chartKinds.includes(kind)) return Math.min(360, Math.max(180, h));
  return Math.min(360, Math.max(kind === "label" ? 28 : touchHeight, h));
}

// Restacks one surface for a narrow screen. Area frames that hold widgets become groups that keep their widgets
// together under the frame's title, and widgets joined by pipes stay one scaled drawing. Empty frames, loose pipes,
// separators and widgets hidden on this device drop out.
export function reflow(
  widgets: readonly Widget[],
  device: ReflowDevice,
  pageWidth: number,
  width: number,
): FlowItem[] {
  const shown = widgets.filter(
    (w) => !hiddenKinds.includes(w.kind) && !w.style?.hideOn?.includes(device),
  );
  const frames = shown.filter((w) => w.kind === "rect");
  const parent = new Map<Widget, Widget | undefined>(
    shown.map((w) => [
      w,
      frames
        .filter((f) => inside(f, w))
        .reduce<Widget | undefined>(
          (best, f) => (!best || f.w * f.h < best.w * best.h ? f : best),
          undefined,
        ),
    ]),
  );
  const columns = reflowColumns[device];
  const build = (members: Widget[], room: number): FlowItem[] => {
    const { drawings, rest } = splitDrawings(members.filter((w) => w.kind !== "rect"));
    const pictures = new Map(
      drawings.map(({ box, widgets }): [Widget, Widget[]] => [{ ...widgets[0], ...box }, widgets]),
    );
    const frames = members.filter((w) => w.kind === "rect");
    const order = keepTogether(readingOrder([...frames, ...rest, ...pictures.keys()]));
    return order.flatMap((widget): FlowItem[] => {
      const drawing = pictures.get(widget);
      if (drawing) {
        const height = Math.round(widget.h * Math.min(1, room / widget.w));
        return [{ widget, cols: columns, width: room, height, drawing }];
      }
      if (widget.kind === "rect") {
        const children = build(
          shown.filter((w) => parent.get(w) === widget),
          room - 2 * groupInset,
        );
        return children.length ? [{ widget, cols: columns, width: room, height: 0, children }] : [];
      }
      const cols = span(widget, columns, pageWidth);
      const cell = ((room - flowGap * (columns - 1)) / columns) * cols + flowGap * (cols - 1);
      return [{ widget, cols, width: Math.floor(cell), height: heightOf(widget, cell) }];
    });
  };
  return build(
    shown.filter((w) => !parent.get(w)),
    width,
  );
}
