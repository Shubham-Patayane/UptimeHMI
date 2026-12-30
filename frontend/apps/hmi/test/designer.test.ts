import assert from "node:assert/strict";
import { test } from "vitest";
import { cloneWidgets, insertAt, reshape } from "@uptimehmi/screens/layout/design.ts";
import { fit } from "@uptimehmi/screens/layout/boxes.ts";
import { createPipe } from "@uptimehmi/screens/layout/pipeRoutes.ts";
import { createWidget, freeSpot } from "@uptimehmi/screens/layout/createWidget.ts";
import {
  alignBoxes,
  alignGuides,
  arrangeBoxes,
  boxesIn,
  distributeBoxes,
  snap,
} from "@uptimehmi/screens/layout/arrange.ts";
import { record, travel, type Snapshot } from "@uptimehmi/screens/layout/draft.ts";
import { duplicatePage } from "../src/features/designer/pages.ts";
import { changeSource, operatorPage } from "../src/features/opc/opcProject.ts";
import { demoEndpoint, emptySource, type Mapping, type Source } from "@uptimehmi/model/opc.ts";
import type { Program } from "@uptimehmi/model/program.ts";
import {
  blankPage,
  defaultLayout,
  defaultSize,
  kinds,
  parseLayout,
  type Page,
} from "@uptimehmi/model/screens.ts";
import { tags } from "@uptimehmi/model/tags.ts";

test("drop positions address gaps before removal, including the last position", () => {
  const original = ["tank", "bar", "trend"];
  assert.deepEqual(insertAt(original, "tank", 2), ["bar", "tank", "trend"]);
  assert.deepEqual(insertAt(original, "tank", 3), ["bar", "trend", "tank"]);
  assert.deepEqual(insertAt(original, "trend", 0), ["trend", "tank", "bar"]);
  assert.deepEqual(insertAt(original, "bar", 2), original);
  assert.deepEqual(insertAt(original, "toggle", 1), ["tank", "toggle", "bar", "trend"]);
  assert.deepEqual(original, ["tank", "bar", "trend"]);
});

test("moves snap to the 10px grid and boxes are kept whole and on screen", () => {
  assert.equal(snap(14), 10);
  assert.equal(snap(15), 20);
  assert.equal(snap(-4), -0);
  const screen = { width: 400, height: 300 };
  assert.deepEqual(fit(screen, { x: -30, y: 290, w: 100, h: 50 }), { x: 0, y: 250, w: 100, h: 50 });
  assert.deepEqual(fit(screen, { x: 10, y: 10, w: 900, h: 5 }), { x: 0, y: 10, w: 400, h: 20 });
  assert.deepEqual(fit(screen, { x: 10.4, y: 9.6, w: 60.5, h: 40 }), {
    x: 10,
    y: 10,
    w: 61,
    h: 40,
  });
});

test("align snaps boxes to the selection bounds; distribute spaces them evenly in input order", () => {
  const boxes = [
    { x: 10, y: 50, w: 40, h: 20 },
    { x: 100, y: 10, w: 20, h: 60 },
    { x: 60, y: 30, w: 10, h: 10 },
  ];
  assert.deepEqual(
    alignBoxes(boxes, "left").map((b) => b.x),
    [10, 10, 10],
  );
  assert.deepEqual(
    alignBoxes(boxes, "right").map((b) => b.x),
    [80, 100, 110],
  );
  assert.deepEqual(
    alignBoxes(boxes, "center").map((b) => b.x),
    [45, 55, 60],
  );
  assert.deepEqual(
    alignBoxes(boxes, "top").map((b) => b.y),
    [10, 10, 10],
  );
  assert.deepEqual(
    alignBoxes(boxes, "bottom").map((b) => b.y),
    [50, 10, 60],
  );
  assert.deepEqual(
    alignBoxes(boxes, "middle").map((b) => b.y),
    [30, 10, 35],
  );
  // Span 10..120 holds 70px of boxes, leaving two 20px gaps.
  assert.deepEqual(
    distributeBoxes(boxes, "x").map((b) => b.x),
    [10, 100, 70],
  );
  assert.deepEqual(distributeBoxes(boxes.slice(0, 2), "x"), boxes.slice(0, 2));
  assert.deepEqual(
    arrangeBoxes(boxes, "w", boxes[1]).map((b) => b.w),
    [20, 20, 20],
  );
  assert.deepEqual(boxes[0], { x: 10, y: 50, w: 40, h: 20 });
});

test("marquee picks overlapping boxes and guides snap to nearby edges and centers", () => {
  const boxes = [
    { id: "a", x: 0, y: 0, w: 50, h: 50 },
    { id: "b", x: 100, y: 100, w: 50, h: 50 },
  ];
  assert.deepEqual(
    boxesIn({ x: 40, y: 40, w: 70, h: 70 }, boxes).map((b) => b.id),
    ["a", "b"],
  );
  assert.deepEqual(boxesIn({ x: 60, y: 0, w: 20, h: 200 }, boxes), []);
  const near = alignGuides({ x: 103, y: 300, w: 30, h: 40 }, boxes);
  assert.deepEqual([near.dx, near.dy, near.vertical, near.horizontal], [-3, 0, [100], []]);
  const center = alignGuides({ x: 6, y: 200, w: 40, h: 40 }, boxes);
  assert.deepEqual([center.dx, center.vertical], [-1, [25]]);
  assert.equal(alignGuides({ x: 110, y: 300, w: 10, h: 10 }, boxes).dx, 0);
});

test("copies get new ids inside the page limit and resized pipes keep their route in the box", () => {
  const pipe = createPipe(
    [
      [20, 20],
      [220, 20],
    ],
    { width: 400, height: 300 },
    "base",
  );
  const half = reshape(pipe, { ...pipe, w: pipe.w / 2 });
  assert.ok(half.kind === "pipe" && half.points.every(([x]) => x <= half.w));
  const page = { ...blankPage("p", "P"), widgets: [pipe] };
  const [copy] = cloneWidgets([pipe], page);
  assert.notEqual(copy.id, pipe.id);
  assert.deepEqual([copy.x, copy.y], [pipe.x + 20, pipe.y + 20]);
  const full = { ...page, widgets: Array.from({ length: 119 }, () => pipe) };
  assert.equal(cloneWidgets([pipe, pipe], full).length, 1);
  const edge = { ...pipe, x: page.width - pipe.w, y: 0 };
  assert.equal(cloneWidgets([edge], page)[0].x, edge.x);
  const parked = { ...pipe, x: page.width + 100, y: 0 };
  assert.equal(cloneWidgets([parked], page)[0].x, parked.x + 20);
  // A widget on a wide page is not lost beside a narrower one.
  const wide = { width: 3000, height: 2000 };
  assert.equal(cloneWidgets([parked], page, wide)[0].x, page.width - pipe.w);
});

test("new widgets land on the first clear spot and never overlap existing ones", () => {
  const page: Page = blankPage("p", "P");
  const first = createWidget("toggle", emptySource, page, "base");
  assert.deepEqual([first.x, first.y], [20, 20]);
  page.widgets = [first];
  const second = createWidget("toggle", emptySource, page, "base");
  assert.ok(second.x >= first.x + first.w + 10 || second.y >= first.y + first.h + 10);
  const dropped = createWidget("gauge", emptySource, page, "base", { x: 1275, y: 13 });
  assert.deepEqual(
    [dropped.x, dropped.y, dropped.w, dropped.h],
    [1280 - defaultSize.gauge[0], 10, ...defaultSize.gauge],
  );
  const crowded = { ...page, widgets: [{ ...first, x: 0, y: 0, w: 1280, h: 800 }] };
  assert.deepEqual(freeSpot(crowded, 100, 100), { x: 20, y: 20 });
});

test("palette defaults honor mapped data, simulator-only controls and numeric trend windows", () => {
  const source: Source = {
    endpoint: demoEndpoint,
    tags: [
      { ...tags[0], id: "ua_level", node: "ns=1;s=Tank", writable: false },
      { ...tags[4], id: "ua_pump", node: "ns=1;s=Pump", writable: false },
    ],
  };
  const widgets = kinds
    .filter((kind) => kind !== "component")
    .map((kind) => createWidget(kind, source, blankPage("skid", "Skid"), "base"));
  const layout = {
    pages: [{ ...blankPage("skid", "Skid"), widgets }],
    components: [],
    template: null,
  };
  assert.deepEqual(parseLayout(layout, [...tags, ...source.tags]), layout);
  assert.equal(widgets.find((w) => w.kind === "toggle")?.tag, "pump");
  assert.equal(widgets.find((w) => w.kind === "setpoint")?.tag, "target");
  assert.equal(widgets.find((w) => w.kind === "indicator")?.tag, "ua_pump");
  const trend = widgets.find((w) => w.kind === "trend");
  assert.equal(trend?.tag, "ua_level");
  assert.equal(trend?.kind === "trend" && trend.minutes, 5);
  const tank = createWidget("tank", emptySource, blankPage("a", "A"), "base");
  assert.equal(
    createWidget("gauge", emptySource, { ...blankPage("a", "A"), widgets: [tank] }, "base").tag,
    "flow",
  );
});

test("history groups typing, restores page and selection, and drops redo on new edits", () => {
  const initial: Snapshot = {
    layout: defaultLayout,
    pageId: "overview",
    selection: "reading-level",
  };
  const page = duplicatePage(defaultLayout.pages, defaultLayout.pages[0]);
  const added = {
    layout: { ...defaultLayout, pages: [...defaultLayout.pages, page] },
    pageId: page.id,
    selection: null,
  };
  const rename = (name: string) => ({
    ...added,
    layout: { ...defaultLayout, pages: [...defaultLayout.pages, { ...page, name }] },
  });
  const first = record(null, initial, added);
  const typing = record(record(first, added, rename("R")), rename("R"), rename("Rinse"), true);
  const undo = travel(typing, "undo");
  assert.deepEqual(undo.present, added);
  assert.deepEqual(travel(undo, "undo").present, initial);
  assert.deepEqual(travel(undo, "redo").present, rename("Rinse"));
  const branch = record(undo, added, rename("Fill"));
  assert.equal(travel(branch, "redo"), branch);
  assert.equal(branch.base, JSON.stringify(initial.layout));
});

test("blocking PLC writes is refused while a control still drives the tag", () => {
  const pump: Mapping = { ...tags[4], id: "ua_pump", node: "ns=1;s=Pump", writable: true };
  const source: Source = { endpoint: demoEndpoint, tags: [pump] };
  const page = blankPage("skid", "Skid");
  const toggle = createWidget("toggle", source, page, "base");
  assert.equal(toggle.tag, "ua_pump");
  const layout = { pages: [{ ...page, widgets: [toggle] }], components: [], template: null };
  const blocked = { ...source, tags: [{ ...pump, writable: false }] };
  assert.throws(() => changeSource(layout, source, blocked), /drives controls on Skid/);
  const indicator = { ...toggle, kind: "indicator" as const };
  assert.deepEqual(
    changeSource({ ...layout, pages: [{ ...page, widgets: [indicator] }] }, source, blocked),
    { opc: blocked },
  );
  assert.deepEqual(
    changeSource(layout, source, { ...source, tags: [{ ...pump, label: "Feed pump" }] }).opc.tags[0]
      .writable,
    true,
  );
});

test("a tag keeps its ID when its address changes, and changes that break a step are refused", () => {
  const pump: Mapping = { ...tags[4], id: "ua_pump", node: "ns=1;s=Pump", writable: true };
  const level: Mapping = { ...tags[0], id: "ua_level", node: "ns=1;s=Level", writable: false };
  const source: Source = { endpoint: demoEndpoint, tags: [pump, level] };
  const layout = { pages: [blankPage("skid", "Skid")], components: [], template: null };
  const program: Program = {
    name: "Fill",
    steps: [
      { kind: "write", tag: "ua_pump", value: true },
      { kind: "until", tag: "ua_level", op: ">=", value: 60, timeout: 30 },
      { kind: "jump", tag: "ua_pump", op: "==", value: false, to: 1 },
    ],
  };

  // Presets, alarms, scripts and logging name a tag by its ID, so moving it must not change that.
  const other = { ...source, tags: [{ ...pump, node: "ns=1;s=Pump2" }, level] };
  assert.deepEqual(changeSource(layout, source, other, program), { opc: other });
  const elsewhere = { ...source, endpoint: "opc.tcp://plc:4840" };
  assert.deepEqual(changeSource(layout, source, elsewhere, program), { opc: elsewhere });

  // Removing or retyping a mapping a step uses, or blocking writes a step makes, names the steps.
  assert.throws(
    () => changeSource(layout, source, { ...source, tags: [pump] }, program),
    /“Tank level” is used on sequence step 2\. Rebind or remove those steps in Sequences first\./,
  );
  assert.throws(
    () =>
      changeSource(
        layout,
        source,
        { ...source, tags: [{ ...pump, type: "number", min: 0, max: 1 }, level] },
        program,
      ),
    /is used on sequence step 1, sequence step 3/,
  );
  assert.throws(
    () =>
      changeSource(
        layout,
        source,
        { ...source, tags: [{ ...pump, writable: false }, level] },
        program,
      ),
    /“Feed pump” drives controls on sequence step 1\. Rebind or remove those steps in Sequences before blocking writes\./,
  );
  // A step that only reads the tag does not stop it becoming read-only.
  const reads: Program = { ...program, steps: program.steps.slice(1) };
  const blocked = { ...source, tags: [{ ...pump, writable: false }, level] };
  assert.deepEqual(changeSource(layout, source, blocked, reads), { opc: blocked });

  // Widgets and steps are listed together.
  const page = {
    ...layout.pages[0],
    widgets: [createWidget("toggle", source, layout.pages[0], "base")],
  };
  assert.throws(
    () => changeSource({ ...layout, pages: [page] }, source, { ...source, tags: [level] }, program),
    /is used on Skid, sequence step 1, sequence step 3\. Rebind or remove its widgets in Screen designer and those steps in Sequences first\./,
  );
});

test("page copies keep screen size and layers; generated OPC UA pages pass the shared validator", () => {
  const page = duplicatePage(defaultLayout.pages, defaultLayout.pages[0]);
  assert.deepEqual(
    [page.width, page.height, page.layers],
    [1280, 800, defaultLayout.pages[0].layers],
  );
  const mapped: Mapping[] = Array.from({ length: 30 }, (_, i) => ({
    ...tags[i % 2 ? 4 : 1],
    id: `ua_${i}`,
    label: `Signal ${i}`,
    node: `ns=1;s=S${i}`,
    writable: false as const,
  }));
  const generated = operatorPage(defaultLayout, mapped);
  const layout = { ...defaultLayout, pages: [page, ...defaultLayout.pages, generated] };
  assert.deepEqual(parseLayout(layout, [...tags, ...mapped]), layout);
  assert.equal(generated.widgets.length, 30);
});
