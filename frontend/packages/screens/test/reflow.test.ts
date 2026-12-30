import assert from "node:assert/strict";
import { test } from "vitest";
import {
  defaultStyle,
  type Kind,
  type Widget,
  type WidgetStyle,
} from "@uptimehmi/model/screens.ts";
import {
  readingOrder,
  reflow,
  reflowDevice,
  type FlowItem,
} from "@uptimehmi/screens/layout/reflow.ts";

const box = (
  id: string,
  kind: Kind,
  x: number,
  y: number,
  w: number,
  h: number,
  style: Partial<WidgetStyle> = {},
) =>
  ({
    id,
    kind,
    label: id,
    tag: "",
    layer: "base",
    x,
    y,
    w,
    h,
    style: { ...defaultStyle, ...style },
  }) as Widget;
const ids = (items: FlowItem[]): unknown[] =>
  items.map((i) => (i.children ? [i.widget.id, ids(i.children)] : i.widget.id));

test("picks the device from the available width and the page width", () => {
  assert.equal(reflowDevice(1280, 1280), null);
  assert.equal(reflowDevice(1024, 1280), null);
  assert.equal(reflowDevice(900, 1280), "tablet");
  assert.equal(reflowDevice(600, 1280), "tablet");
  assert.equal(reflowDevice(390, 1280), "phone");
  assert.equal(reflowDevice(820, 800), null);
  assert.equal(reflowDevice(0, 1280), null);
});

test("reads rows top to bottom, then left to right, grouping overlapping vertical centres", () => {
  const widgets = [
    box("right", "reading", 640, 25, 290, 100),
    box("left", "reading", 20, 20, 290, 110),
    box("below", "reading", 20, 150, 290, 110),
    box("middle", "reading", 330, 30, 290, 110),
  ];
  assert.deepEqual(
    readingOrder(widgets).map((w) => w.id),
    ["left", "middle", "right", "below"],
  );
});

test("a column of cards beside a tall drawing follows the drawing", () => {
  const widgets = [
    box("toggle-2", "toggle", 860, 290, 400, 120),
    box("toggle-1", "toggle", 860, 150, 400, 120),
    box("plant", "diagram", 20, 150, 820, 410),
    box("trend", "trend", 20, 580, 1240, 200),
  ];
  assert.deepEqual(
    readingOrder(widgets).map((w) => w.id),
    ["plant", "toggle-1", "toggle-2", "trend"],
  );
});

test("frames that hold widgets become groups; empty frames, pipes and separators drop out", () => {
  const widgets = [
    box("title", "label", 20, 10, 400, 40),
    box("frame", "rect", 20, 60, 600, 300),
    box("in-b", "reading", 340, 100, 260, 110),
    box("in-a", "reading", 40, 100, 260, 110),
    box("inner", "rect", 40, 230, 560, 120),
    box("deep", "toggle", 60, 260, 200, 40),
    box("empty", "rect", 700, 60, 200, 200),
    box("pipe", "pipe", 300, 380, 200, 40),
    box("rule", "separator", 20, 400, 600, 20),
    box("after", "reading", 20, 440, 290, 110),
  ];
  assert.deepEqual(ids(reflow(widgets, "tablet", 1280, 744)), [
    "title",
    ["frame", ["in-a", "in-b", ["inner", ["deep"]]]],
    "after",
  ]);
});

test("hideOn leaves a widget out on the named devices only", () => {
  const widgets = [
    box("a", "reading", 20, 20, 200, 100, { hideOn: ["phone"] }),
    box("b", "reading", 240, 20, 200, 100),
  ];
  assert.deepEqual(ids(reflow(widgets, "phone", 1280, 366)), ["b"]);
  assert.deepEqual(ids(reflow(widgets, "tablet", 1280, 744)), ["a", "b"]);
});

test("a frame hidden on a device lets its widgets flow on their own", () => {
  const widgets = [
    box("frame", "rect", 0, 0, 600, 300, { hideOn: ["tablet"] }),
    box("in", "reading", 20, 40, 200, 100),
  ];
  assert.deepEqual(ids(reflow(widgets, "tablet", 1280, 744)), ["in"]);
});

test("widths: two cards per tablet row, full width for charts, drawings, wide widgets and span full", () => {
  const widgets = [
    box("card", "reading", 20, 20, 290, 110),
    box("link", "nav", 330, 20, 140, 40),
    box("wide", "reading", 20, 150, 900, 110),
    box("forced", "reading", 20, 280, 200, 110, { span: "full" }),
    box("chart", "trend", 20, 400, 400, 200),
  ];
  const tablet = reflow(widgets, "tablet", 1280, 744);
  assert.deepEqual(
    tablet.map((i) => i.cols),
    [2, 1, 4, 4, 4],
  );
  assert.equal(tablet[0].width, 366);
  assert.equal(tablet[2].width, 744);
  const phone = reflow(widgets, "phone", 1280, 366);
  assert.deepEqual(
    phone.map((i) => i.cols),
    [2, 1, 2, 2, 2],
  );
});

test("heights keep touch targets, cap tall cards and keep drawing proportions", () => {
  const widgets = [
    box("compact", "toggle", 20, 20, 180, 30),
    box("tall", "reading", 20, 60, 200, 600),
    box("plant", "diagram", 20, 700, 820, 410),
    box("logo", "image", 900, 20, 120, 60),
    box("chart", "trend", 20, 1200, 1240, 120),
  ];
  const heights = Object.fromEntries(
    reflow(widgets, "phone", 1280, 366).map((i) => [i.widget.id, i.height]),
  );
  assert.deepEqual(heights, { compact: 44, tall: 360, plant: 183, logo: 90, chart: 180 });
});

test("widgets joined by pipes stay together as one drawing inside their frame", () => {
  const widgets = [
    box("frame", "rect", 0, 0, 860, 400),
    box("p1", "pipe", 190, 100, 140, 24),
    box("tank", "tank", 320, 60, 140, 240),
    box("heater", "heatpump", 60, 60, 140, 240),
    box("note", "label", 210, 200, 80, 30),
    box("lamp", "led", 60, 340, 200, 40),
    box("loose", "pipe", 600, 340, 100, 24),
  ];
  const [frame] = reflow(widgets, "phone", 1280, 366);
  const [drawing, lamp] = frame.children!;
  // In paint order, so that pipes stay behind the equipment, with the label that lies between them.
  assert.deepEqual(
    drawing.drawing!.map((w) => w.id),
    ["p1", "tank", "heater", "note"],
  );
  const { x, y, w, h } = drawing.widget;
  assert.deepEqual([x, y, w, h], [60, 60, 400, 240]);
  assert.deepEqual([drawing.width, drawing.height], [342, 205]);
  assert.equal(lamp.widget.id, "lamp");
  assert.equal(frame.children!.length, 2);
});

test("a drawing without a frame also stays together, and is never enlarged", () => {
  const widgets = [
    box("a", "pump", 0, 0, 100, 100),
    box("b", "tank", 200, 0, 100, 100),
    box("pipe", "pipe", 90, 40, 120, 24),
    box("card", "reading", 0, 200, 200, 100),
  ];
  const [drawing, card] = reflow(widgets, "tablet", 1280, 744);
  assert.equal(drawing.drawing!.length, 3);
  assert.equal(drawing.height, 100);
  assert.equal(card.widget.id, "card");
});

test("a list of lamps stays together beside cards of other heights", () => {
  const widgets = [
    box("card", "reading", 0, 0, 160, 140),
    box("lamp-1", "led", 200, 0, 180, 30),
    box("lamp-2", "led", 200, 40, 180, 30),
    box("lamp-3", "led", 200, 150, 180, 30),
    box("other", "reading", 400, 0, 160, 60),
    box("last", "reading", 400, 80, 160, 60),
  ];
  const order = ids(reflow(widgets, "tablet", 1280, 744)) as string[];
  const first = order.indexOf("lamp-1");
  assert.deepEqual(order.slice(first, first + 3), ["lamp-1", "lamp-2", "lamp-3"]);
});
