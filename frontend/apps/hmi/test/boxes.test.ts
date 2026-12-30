import assert from "node:assert/strict";
import { test } from "vitest";
import { blankPage, limits, type Page, type Widget } from "@uptimehmi/model/screens.ts";
import { fitAround, onPage, placeAt, refit, within } from "@uptimehmi/screens/layout/boxes.ts";
import { createPipe } from "@uptimehmi/screens/layout/pipeRoutes.ts";
import { createWidget } from "@uptimehmi/screens/layout/createWidget.ts";
import { followGesture, noGuides } from "../src/features/designer/canvas/canvasGesture.ts";
import { canvasLocal, clampShift } from "../src/features/designer/canvas/canvasPointer.ts";
import { edgeSpeed } from "../src/features/designer/canvas/useEdgeScroll.ts";

const page = { width: 400, height: 300 };
const room = limits.outside;
const box = { x: 0, y: 0, w: 100, h: 50 };

test("a box may lie beside the page, up to the end of the room around it", () => {
  assert.deepEqual(fitAround(page, { ...box, x: -300 }), { ...box, x: -300 });
  assert.equal(fitAround(page, { ...box, x: -room - 5 }).x, -room);
  assert.equal(fitAround(page, { ...box, y: 9999 }).y, page.height + room - box.h);
  assert.equal(fitAround(page, { ...box, w: 99999 }).w, page.width + 2 * room);
});

test("operators see a widget as soon as part of it is on the page", () => {
  assert.equal(within(page, { ...box, x: 300 }), true);
  assert.equal(within(page, { ...box, x: 301 }), false);
  assert.equal(onPage(page, { ...box, x: 399 }), true);
  assert.equal(onPage(page, { ...box, x: 400 }), false);
  assert.equal(onPage(page, { ...box, y: -50 }), false);
});

test("a new widget stays on the page unless it is placed beside it", () => {
  assert.equal(placeAt(page, { ...box, x: 390 }, { x: 390, y: 0 }).x, 300);
  assert.equal(placeAt(page, { ...box, x: 390 }).x, 300);
  assert.equal(placeAt(page, { ...box, x: 450 }, { x: 450, y: 0 }).x, 450);
  const source = { tags: [] } as unknown as Parameters<typeof createWidget>[1];
  const blank = blankPage("p", "P");
  assert.equal(createWidget("rect", source, blank, "base", { x: -400, y: 20 }).x, -400);
});

test("a pipe along the edge keeps its box on the page; one drawn beside the page stays there", () => {
  assert.equal(createPipe([[0, 50], [100, 50]], page, "base").x, 0); // prettier-ignore
  assert.equal(createPipe([[-200, 50], [-100, 50]], page, "base").x, -212); // prettier-ignore
});

test("resizing the page keeps its widgets on it and parked ones beside the same edge", () => {
  const small = { width: 320, height: 240 };
  assert.equal(refit(page, small, { ...box, x: 300 }).x, 220);
  assert.equal(refit(page, small, { ...box, x: 450 }).x, 370);
  assert.equal(refit(page, small, { ...box, x: -150 }).x, -150);
  assert.equal(refit(page, small, { ...box, y: 400 }).y, 340);
});

test("the pointer, moves and nudges reach the room around the page", () => {
  const surface = { left: 100, top: 100 } as DOMRect;
  assert.deepEqual(canvasLocal({ clientX: 50, clientY: 400 }, surface, page, 0.5), [-100, 600]);
  assert.deepEqual(canvasLocal({ clientX: -9999, clientY: 0 }, surface, page, 1), [-room, -100]);
  assert.deepEqual(clampShift(box, -50, 2000, page), [-50, page.height + room - box.h]);
});

test("a dragged widget crosses the page edge, lining up with it on the way", () => {
  const widget = { ...box, id: "a", kind: "rect", layer: "base" } as unknown as Widget;
  const odd: Page = { ...blankPage("p", "P"), width: 1366, height: 768, widgets: [widget] };
  const start = new Map([["a", box]]);
  const drag = (mode: "move" | "resize", at: [number, number]) =>
    followGesture({
      gesture: {
        id: "a",
        mode,
        from: [0, 0],
        start,
        boxes: start,
        guides: noGuides,
        collapse: false,
      },
      at,
      free: false,
      page: odd,
      hidden: new Set(),
    }).boxes.get("a")!;
  assert.equal(drag("move", [-300, 0]).x, -300);
  assert.equal(drag("move", [1268, 0]).x, 1266);
  assert.equal(drag("move", [1500, 0]).x, 1500);
  assert.equal(drag("resize", [1264, 0]).w, 1366);
  assert.equal(drag("resize", [1400, 0]).w, 1500);
});

test("the workspace scrolls only while the pointer is held at its edge", () => {
  assert.equal(edgeSpeed(500, 0, 1000), 0);
  assert.ok(edgeSpeed(5, 0, 1000) < 0);
  assert.ok(edgeSpeed(995, 0, 1000) > 0);
  assert.equal(edgeSpeed(5000, 0, 1000), 14);
});
