import assert from "node:assert/strict";
import { test } from "vitest";
import { createWidget } from "@uptimehmi/screens/layout/createWidget.ts";
import { emptySource } from "@uptimehmi/model/opc.ts";
import { defaultButton, defaultSize, defaultStyle, parseLayout } from "@uptimehmi/model/screens.ts";
import { tags } from "@uptimehmi/model/tags.ts";
import { page, widget, withWidgets } from "@uptimehmi/model/testing.ts";

test("buttons choose an action, a page target and a write value; buttons saved without them stay momentary", () => {
  const button = {
    id: "go",
    kind: "button",
    tag: "pump",
    label: "Start",
    layer: "process",
    x: 20,
    y: 20,
    w: defaultSize.button[0],
    h: defaultSize.button[1],
    ...defaultButton,
  };
  const { action: _a, target: _t, writeValue: _v, ...legacy } = button;
  assert.deepEqual(parseLayout(withWidgets(legacy)), withWidgets(button));
  for (const changes of [
    { action: "toggle" },
    { action: "write", writeValue: 0 },
    { action: "write", tag: "speed", writeValue: 42.5 },
    { action: "nav", tag: "", target: "transfer" },
    { action: "dialog", tag: "", target: "" },
    { action: "nav", target: "transfer" },
  ]) {
    const input = withWidgets({ ...button, ...changes });
    assert.deepEqual(parseLayout(input), input);
  }
  for (const action of ["", "Toggle", "press", null, 1]) {
    assert.throws(
      () => parseLayout(withWidgets({ ...button, action })),
      /Button action must be momentary, toggle, write, nav, or dialog/,
    );
  }
  for (const target of ["two words", "-lead", null, 3]) {
    assert.throws(
      () => parseLayout(withWidgets({ ...button, action: "nav", target })),
      /Button target/,
    );
  }
  for (const writeValue of [NaN, Infinity, "1", null, true]) {
    assert.throws(
      () => parseLayout(withWidgets({ ...button, action: "write", writeValue })),
      /Button value/,
    );
  }
  for (const changes of [
    { action: "toggle", tag: "speed" },
    { action: "momentary", tag: "" },
    { action: "write", tag: "level" },
    { action: "nav", tag: "missing" },
  ])
    assert.throws(() => parseLayout(withWidgets({ ...button, ...changes })), /binding/);
  assert.throws(() => parseLayout(withWidgets({ ...button, extra: 1 })), /fields/);
  const made = createWidget("button", emptySource, { ...page, widgets: [] }, "process");
  assert.deepEqual(made.kind === "button" && [made.action, made.target, made.writeValue], [
    "momentary",
    "",
    1,
  ]);
});

test("embedded pages and separators carry no tag and round-trip their settings", () => {
  assert.deepEqual(
    [defaultSize.embed, defaultSize.separator],
    [
      [420, 280],
      [240, 20],
    ],
  );
  const embed = {
    id: "inset",
    kind: "embed",
    tag: "",
    label: "Embedded page",
    layer: "process",
    x: 20,
    y: 20,
    w: defaultSize.embed[0],
    h: defaultSize.embed[1],
    target: "transfer",
  };
  const separator = {
    id: "rule",
    kind: "separator",
    tag: "",
    label: "Separator",
    layer: "process",
    x: 20,
    y: 320,
    w: defaultSize.separator[0],
    h: defaultSize.separator[1],
    orientation: "horizontal",
  };
  for (const w of [
    embed,
    { ...embed, target: "" },
    separator,
    { ...separator, orientation: "vertical" },
  ]) {
    assert.deepEqual(parseLayout(withWidgets(w)), withWidgets(w));
  }
  for (const target of ["two words", "-lead", null, 3]) {
    assert.throws(
      () => parseLayout(withWidgets({ ...embed, target })),
      /Embedded page target must be a page id or empty/,
    );
  }
  for (const orientation of ["", "Horizontal", "diagonal", null]) {
    assert.throws(
      () => parseLayout(withWidgets({ ...separator, orientation })),
      /Separator orientation/,
    );
  }
  for (const w of [embed, separator]) {
    for (const tag of ["level", "pump", null]) {
      assert.throws(
        () => parseLayout(withWidgets({ ...w, tag })),
        new RegExp(`${w.kind} widget .* has no tag`),
      );
    }
    assert.throws(() => parseLayout(withWidgets({ ...w, extra: 1 })), /fields/);
  }
  const { target: _, ...untargeted } = embed;
  assert.throws(() => parseLayout(withWidgets(untargeted)), /fields/);
  const blank = { ...page, widgets: [] };
  const made = (["embed", "separator"] as const).map((kind) =>
    createWidget(kind, emptySource, blank, "process"),
  );
  assert.deepEqual(
    made,
    [
      { kind: "embed", tag: "", layer: "process", w: 420, h: 280, style: defaultStyle, target: "" },
      {
        kind: "separator",
        tag: "",
        layer: "process",
        w: 240,
        h: 20,
        style: defaultStyle,
        orientation: "horizontal",
      },
    ].map((expected, i) => ({
      ...expected,
      id: made[i].id,
      label: made[i].label,
      x: made[i].x,
      y: made[i].y,
    })),
  );
  assert.deepEqual(parseLayout({ pages: [{ ...blank, widgets: made }] }).pages[0].widgets, made);
});

test("bindings respect known kinds, tag types and write access", () => {
  for (const [kind, tag] of [
    ["unknown", "level"],
    ["reading", "missing"],
    ["gauge", "pump"],
    ["tank", "drain"],
    ["indicator", "speed"],
    ["toggle", "target"],
    ["setpoint", "pump"],
    ["setpoint", "level"],
  ])
    assert.throws(() => parseLayout(withWidgets({ ...widget, kind, tag })), /binding/);
});

test("pilot lights, sliders and progress bars round-trip and bind only to their tag type", () => {
  assert.deepEqual(
    [defaultSize.led, defaultSize.slider, defaultSize.progress],
    [
      [140, 30],
      [260, 30],
      [220, 30],
    ],
  );
  const widgets = (
    [
      ["led", "pump"],
      ["slider", "speed"],
      ["progress", "level"],
      ["progress", "target"],
    ] as const
  ).map(([kind, tag], i) => ({
    id: `w${i}`,
    kind,
    tag,
    label: "Signal",
    layer: "process",
    x: 20 + i * 260,
    y: 20,
    w: defaultSize[kind][0],
    h: defaultSize[kind][1],
  }));
  assert.deepEqual(parseLayout(withWidgets(...widgets)), withWidgets(...widgets));
  for (const [kind, tag] of [
    ["led", "level"],
    ["led", ""],
    ["slider", "level"],
    ["slider", "pump"],
    ["progress", "pump"],
    ["progress", "missing"],
  ])
    assert.throws(() => parseLayout(withWidgets({ ...widgets[0], kind, tag })), /binding/);
  const readOnly = {
    ...tags.find((t) => t.id === "speed")!,
    id: "ua_speed",
    node: "ns=1;s=Speed",
    writable: false,
  };
  const slider = withWidgets({ ...widgets[1], tag: readOnly.id });
  assert.throws(() => parseLayout(slider, [...tags, readOnly]), /binding/);
  assert.deepEqual(parseLayout(slider, [...tags, { ...readOnly, writable: true }]), slider);
  assert.throws(() => parseLayout(withWidgets({ ...widgets[0], min: 0 })), /fields/);
  const blank = { ...page, widgets: [] };
  const made = (["led", "slider", "progress"] as const).map((kind) =>
    createWidget(kind, emptySource, blank, "process"),
  );
  assert.deepEqual(
    made.map((w) => [w.kind, w.tag, w.w, w.h]),
    [
      ["led", "pump", 140, 30],
      ["slider", "target", 260, 30],
      ["progress", "level", 220, 30],
    ],
  );
});
