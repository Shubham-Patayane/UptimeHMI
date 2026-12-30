import assert from "node:assert/strict";
import { test } from "vitest";
import { duplicatePage } from "../src/features/designer/pages.ts";
import { defaultStyle, limits, parseLayout } from "@uptimehmi/model/screens.ts";
import { layout, page, widget, withWidgets } from "@uptimehmi/model/testing.ts";

test("page copies have independent settings, fresh IDs and bounded unique names; first tab survives save", () => {
  const original = { ...page, name: "A".repeat(limits.name) };
  const copy = duplicatePage([original], original);
  const another = duplicatePage([original, { ...copy, name: copy.name.toUpperCase() }], original);
  const pages = [another, original, copy];
  const ids = pages.flatMap((p) => [p.id, ...p.widgets.map((w) => w.id)]);
  assert.equal(new Set(ids).size, ids.length);
  assert.deepEqual(parseLayout({ pages }).pages[0], another);
  for (const [i, w] of copy.widgets.entries()) {
    assert.notEqual(w, original.widgets[i]);
    assert.deepEqual({ ...w, id: original.widgets[i].id }, original.widgets[i]);
  }
  while (pages.length < limits.pages) pages.push(duplicatePage(pages, original));
  assert.deepEqual(parseLayout({ pages }), layout(...pages));
  assert.throws(() => duplicatePage(pages, original), /pages/);
});

test("diagrams bind items and pipes to their own tags and reject dangling endpoints", () => {
  const plant = {
    id: "plant",
    kind: "diagram",
    tag: "",
    label: "Process",
    layer: "process",
    x: 20,
    y: 150,
    w: 820,
    h: 410,
    items: [
      { id: "tank", type: "tank", tag: "level", x: 20, y: 30 },
      { id: "pump", type: "pump", tag: "pump", x: 50, y: 30 },
    ],
    pipes: [{ id: "feed", from: "tank", to: "pump", tag: "pump" }],
  };
  assert.deepEqual(parseLayout(withWidgets(plant)), withWidgets(plant));
  const bad: Array<Partial<typeof plant>> = [
    { tag: "level" },
    { items: [{ id: "a", type: "tank", tag: "pump", x: 1, y: 1 }], pipes: [] },
    { items: [{ id: "a", type: "tank", tag: "level", x: 1.5, y: 1 }], pipes: [] },
    { items: [{ id: "a", type: "tank", tag: "level", x: 101, y: 1 }], pipes: [] },
    { pipes: [{ id: "feed", from: "tank", to: "missing", tag: "pump" }] },
    { pipes: [{ id: "feed", from: "tank", to: "tank", tag: "pump" }] },
    { pipes: [{ id: "feed", from: "tank", to: "pump", tag: "missing" }] },
  ];
  for (const change of bad) assert.throws(() => parseLayout(withWidgets({ ...plant, ...change })));
});

test("pages scale to fit width unless they choose fit or fixed; saved pages without scaling still load", () => {
  const { scaling: _, ...unscaled } = page;
  assert.equal(parseLayout({ pages: [unscaled] }).pages[0].scaling, "fit-width");
  for (const scaling of ["fit-width", "fit", "fixed"]) {
    assert.equal(parseLayout({ pages: [{ ...page, scaling }] }).pages[0].scaling, scaling);
  }
  for (const scaling of ["", "fill", "FIT", null, 1, undefined]) {
    assert.throws(() => parseLayout({ pages: [{ ...page, scaling }] }), /scaling/);
  }
  assert.throws(
    () => parseLayout({ pages: [{ id: "old", name: "Old", width: 1280, widgets: [] }] }),
    /fields/,
  );
});

test("widget appearance defaults when omitted and accepts only theme or #rrggbb colors and a bounded radius", () => {
  const { style: _, ...plain } = widget;
  assert.deepEqual(
    parseLayout({ pages: [{ ...page, widgets: [plain] }] }).pages[0].widgets[0].style,
    defaultStyle,
  );
  const style = {
    fill: "#102030",
    stroke: "#AABBCC",
    text: "",
    radius: 0,
    hideHeader: true,
    valueMap: "",
    expression: "",
    variant: "compact",
    size: "sm",
    accent: "#22AA55",
    showState: false,
  };
  for (const custom of [style, { ...style, radius: 40, hideHeader: false }]) {
    const input = withWidgets({ ...widget, style: custom });
    assert.deepEqual(parseLayout(input), input);
  }
  for (const fill of ["red", "#fff", "#12345g", " #102030", null, 0]) {
    assert.throws(
      () => parseLayout(withWidgets({ ...widget, style: { ...style, fill } })),
      /colors/,
    );
  }
  assert.throws(
    () => parseLayout(withWidgets({ ...widget, style: { ...style, text: "#0000001" } })),
    /colors/,
  );
  for (const radius of [-1, 41, 2.5, "10", true, NaN]) {
    assert.throws(
      () => parseLayout(withWidgets({ ...widget, style: { ...style, radius } })),
      /radius/,
    );
  }
  assert.throws(
    () => parseLayout(withWidgets({ ...widget, style: { ...style, hideHeader: "yes" } })),
    /header/,
  );
  for (const bad of [null, {}, { ...style, shadow: true }, [], undefined]) {
    assert.throws(() => parseLayout(withWidgets({ ...widget, style: bad })), /fields/);
  }
});
