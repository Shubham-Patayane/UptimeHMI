import assert from "node:assert/strict";
import { test } from "vitest";
import { createWidget } from "@uptimehmi/screens/layout/createWidget.ts";
import { emptySource } from "@uptimehmi/model/opc.ts";
import {
  defaultButton,
  defaultLayout,
  defaultSize,
  limits,
  parseLayout,
} from "@uptimehmi/model/screens.ts";
import { tags } from "@uptimehmi/model/tags.ts";
import { layout, page, widget, withWidgets } from "@uptimehmi/model/testing.ts";

test("demo screens round-trip as independent data, including all widget kinds", () => {
  const parsed = parseLayout(defaultLayout);
  assert.deepEqual(parsed, defaultLayout);
  assert.notEqual(parsed.pages[0].widgets[0], widget);
  assert.deepEqual(parseLayout(withWidgets()), withWidgets());
});

test("rejects malformed structures, missing or extra fields and sparse lists", () => {
  const sparse: unknown[] = [];
  sparse.length = 1;
  for (const input of [
    null,
    {},
    [],
    { pages: [] },
    { pages: [null] },
    { pages: sparse },
    { pages: [{ ...page, widgets: {} }] },
    { ...defaultLayout, other: true },
    withWidgets(undefined),
    withWidgets({ id: "w" }),
    withWidgets({ ...widget, writable: true }),
  ])
    assert.throws(() => parseLayout(input), Error);
});

test("enforces page and per-page widget count limits", () => {
  const widgets = Array.from({ length: limits.widgets }, (_, i) => ({ ...widget, id: `w${i}` }));
  const pages = Array.from({ length: limits.pages }, (_, i) => ({
    ...page,
    id: `p${i}`,
    name: `Page ${i}`,
    widgets,
  }));
  assert.deepEqual(parseLayout({ pages }), layout(...pages));
  assert.throws(() => parseLayout({ pages: [...pages, page] }), /pages/);
  assert.throws(() => parseLayout(withWidgets(...widgets, widget)), /widgets/);
});

test("requires unambiguous page names, stable IDs and printable labels", () => {
  assert.throws(() => parseLayout({ pages: [page, { ...page, name: "Other" }] }), /ID/);
  assert.throws(
    () => parseLayout({ pages: [page, { ...page, id: "other", name: " OVERVIEW " }] }),
    /name/,
  );
  assert.throws(() => parseLayout(withWidgets(widget, widget)), /ID/);
  for (const id of ["", "two words", "a".repeat(65), 12]) {
    assert.throws(() => parseLayout(withWidgets({ ...widget, id })), /ID/);
  }
  for (const label of [false, "  ", "a\nb", "x".repeat(limits.label + 1)]) {
    assert.throws(() => parseLayout(withWidgets({ ...widget, label })), /label/);
  }
  assert.throws(
    () => parseLayout({ pages: [{ ...page, name: "x".repeat(limits.name + 1) }] }),
    /name/,
  );
  const trimmed = parseLayout(withWidgets({ ...widget, label: "  Reservoir  " }));
  assert.equal(trimmed.pages[0].widgets[0].label, "Reservoir");
});

test("widgets sit on a known layer, on or beside the screen, in whole pixels", () => {
  const room = limits.outside;
  const right = page.width + room;
  for (const x of [-room - 1, 1.5, "20", NaN, Infinity, null, true, right - limits.minSize + 1]) {
    assert.throws(() => parseLayout(withWidgets({ ...widget, x })), /screen/);
  }
  for (const w of [0, limits.minSize - 1, 10.5, right - widget.x + 1]) {
    assert.throws(() => parseLayout(withWidgets({ ...widget, w })), /screen/);
  }
  assert.throws(
    () => parseLayout(withWidgets({ ...widget, h: page.height + room - widget.y + 1 })),
    /screen/,
  );
  assert.throws(() => parseLayout(withWidgets({ ...widget, layer: "missing" })), /layer/);
  const corner = { ...widget, x: page.width - 20, y: page.height - 20, w: 20, h: 20 };
  assert.deepEqual(parseLayout(withWidgets(corner)), withWidgets(corner));
  const parked = { ...widget, x: -room, y: page.height + room - 20, w: 20, h: 20 };
  assert.deepEqual(parseLayout(withWidgets(parked)), withWidgets(parked));
  for (const width of [limits.screenWidth.min - 1, limits.screenWidth.max + 1, 1280.5]) {
    assert.throws(() => parseLayout({ pages: [{ ...page, width, widgets: [] }] }), /width/);
  }
  assert.throws(
    () => parseLayout({ pages: [{ ...page, height: limits.screenHeight.max + 1 }] }),
    /height/,
  );
});

test("layers need unique IDs, a lock flag and either no tag or an on/off tag", () => {
  const layer = page.layers[0];
  const withLayers = (...layers: unknown[]) => layout({ ...page, layers, widgets: [] });
  assert.deepEqual(
    parseLayout(withLayers({ ...layer, tag: "pump" })),
    withLayers({ ...layer, tag: "pump" }),
  );
  assert.throws(() => parseLayout(withLayers()), /layers/);
  assert.throws(
    () =>
      parseLayout(
        withLayers(
          ...Array.from({ length: limits.layers + 1 }, (_, i) => ({ ...layer, id: `l${i}` })),
        ),
      ),
    /layers/,
  );
  assert.throws(() => parseLayout(withLayers(layer, layer)), /ID/);
  assert.throws(() => parseLayout(withLayers({ ...layer, tag: "level" })), /on\/off/);
  assert.throws(() => parseLayout(withLayers({ ...layer, tag: "missing" })), /on\/off/);
  assert.throws(() => parseLayout(withLayers({ ...layer, locked: "yes" })), /lock/);
  assert.throws(() => parseLayout(withLayers({ ...layer, name: " " })), /name/);
});

test("pages saved on the old 3-column grid are laid out on a 1280px screen", () => {
  const legacy = {
    pages: [
      {
        id: "old",
        name: "Old",
        widgets: [
          { id: "a", kind: "gauge", tag: "flow", label: "Flow", span: 1 },
          { id: "b", kind: "toggle", tag: "pump", label: "Pump", span: 1 },
          { id: "c", kind: "trend", tag: "flow", label: "Flow", span: 3, minutes: 5 },
          { id: "d", kind: "reading", tag: "level", label: "Level", span: 2 },
        ],
      },
    ],
  };
  const [upgraded] = parseLayout(legacy).pages;
  assert.deepEqual(
    { ...upgraded, widgets: [] },
    {
      id: "old",
      name: "Old",
      width: 1280,
      height: 800,
      scaling: "fit-width",
      useTemplate: true,
      widgets: [],
      layers: [{ id: "base", name: "Base", tag: "", locked: false }],
    },
  );
  assert.deepEqual(
    upgraded.widgets.map(({ x, y, w, h, layer }) => [x, y, w, h, layer]),
    [
      [20, 20, 400, 240, "base"],
      [440, 20, 400, 180, "base"],
      [20, 280, 1240, 300, "base"],
      [20, 600, 820, 180, "base"],
    ],
  );
  assert.ok(upgraded.widgets.every((w) => !("span" in w)));
  const diagrams = Array.from({ length: 24 }, (_, i) => ({
    id: `d${i}`,
    kind: "diagram",
    tag: "",
    label: "Plant",
    span: 3,
    items: [],
    pipes: [],
  }));
  const [full] = parseLayout({ pages: [{ id: "full", name: "Full", widgets: diagrams }] }).pages;
  assert.equal(full.height, limits.screenHeight.max);
  assert.equal(Math.max(...full.widgets.map((w) => w.y + w.h)), full.height);
});

test("symbol library and general widgets round-trip with their bindings", () => {
  const at = (i: number) => ({
    layer: "process",
    x: 20 + (i % 5) * 250,
    y: 20 + Math.floor(i / 5) * 260,
  });
  const widgets = (
    [
      ["motor", "pump"],
      ["mixer", "speed"],
      ["compressor", "pump"],
      ["heatexchanger", "temperature"],
      ["filter", "drain"],
      ["checkvalve", "flow"],
      ["controlvalve", "speed"],
      ["sensor", "pressure"],
      ["silo", "level"],
      ["vessel", "level"],
      ["label", ""],
      ["rect", ""],
      ["button", "pump"],
      ["alarm", "drain"],
    ] as const
  ).map(([kind, tag], i) => ({
    id: `w${i}`,
    kind,
    tag,
    label: "High level",
    ...at(i),
    w: defaultSize[kind][0],
    h: defaultSize[kind][1],
    ...(kind === "button" ? defaultButton : {}),
  }));
  assert.deepEqual(parseLayout(withWidgets(...widgets)), withWidgets(...widgets));
});

test("tagless label and frame widgets reject any tag; new kinds reject the wrong tag type", () => {
  const label = {
    id: "note",
    kind: "label",
    tag: "",
    label: "Pump skid",
    layer: "process",
    x: 20,
    y: 20,
    w: 200,
    h: 40,
  };
  for (const kind of ["label", "rect"]) {
    for (const tag of ["level", "missing", null, 0]) {
      assert.throws(
        () => parseLayout(withWidgets({ ...label, kind, tag })),
        new RegExp(`${kind} widget .* has no tag`),
      );
    }
  }
  for (const [kind, tag] of [
    ["controlvalve", "drain"],
    ["silo", "pump"],
    ["vessel", "pump"],
    ["button", "level"],
    ["alarm", "flow"],
    ["button", "missing"],
    ["motor", "missing"],
    ["sensor", ""],
  ])
    assert.throws(() => parseLayout(withWidgets({ ...label, kind, tag })), /binding/);
  const mapped = { ...tags[4], id: "ua_run", node: "ns=1;s=Run", writable: false };
  const button = withWidgets({ ...label, kind: "button", tag: mapped.id, ...defaultButton });
  assert.throws(() => parseLayout(button, [...tags, mapped]), /binding/);
  assert.deepEqual(parseLayout(button, [...tags, { ...mapped, writable: true }]), button);
  assert.throws(() => parseLayout(withWidgets({ ...label, text: "extra" })), /fields/);
});

test("page links carry no tag and target a page id or nothing; plants get 32 pages", () => {
  assert.equal(limits.pages, 32);
  const link = {
    id: "to-transfer",
    kind: "nav",
    tag: "",
    label: "Go to page",
    layer: "process",
    x: 20,
    y: 20,
    w: defaultSize.nav[0],
    h: defaultSize.nav[1],
    target: "transfer",
    mode: "page",
  };
  assert.deepEqual(parseLayout(withWidgets(link)), withWidgets(link));
  assert.deepEqual(
    parseLayout(withWidgets({ ...link, target: "" })),
    withWidgets({ ...link, target: "" }),
  );
  for (const target of ["two words", "-lead", "a".repeat(65), null, 3]) {
    assert.throws(
      () => parseLayout(withWidgets({ ...link, target })),
      /Page link target must be a page id or empty/,
    );
  }
  for (const tag of ["pump", "missing", null]) {
    assert.throws(() => parseLayout(withWidgets({ ...link, tag })), /page link .* has no tag/);
  }
  const { target: _, ...untargeted } = link;
  assert.throws(() => parseLayout(withWidgets(untargeted)), /fields/);
});

test("page links open as a page or a pop-up dialog; links saved without a mode open as a page", () => {
  const link = {
    id: "pop",
    kind: "nav",
    tag: "",
    label: "Details",
    layer: "process",
    x: 20,
    y: 20,
    w: defaultSize.nav[0],
    h: defaultSize.nav[1],
    target: "transfer",
    mode: "dialog",
  };
  assert.deepEqual(parseLayout(withWidgets(link)), withWidgets(link));
  const { mode: _, ...legacy } = link;
  assert.deepEqual(parseLayout(withWidgets(legacy)), withWidgets({ ...legacy, mode: "page" }));
  for (const mode of ["", "Dialog", "popup", null, 1]) {
    assert.throws(
      () => parseLayout(withWidgets({ ...link, mode })),
      /Page link mode must be page or dialog/,
    );
  }
  const made = createWidget("nav", emptySource, { ...page, widgets: [] }, "process");
  assert.equal(made.kind === "nav" && made.mode, "page");
});
