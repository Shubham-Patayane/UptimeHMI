import assert from "node:assert/strict";
import { test } from "vitest";
import { createWidget } from "@uptimehmi/screens/layout/createWidget.ts";
import { compactByDefault, variantKinds } from "@uptimehmi/screens/layout/variants.ts";
import { emptySource } from "@uptimehmi/model/opc.ts";
import {
  baseLayer,
  defaultButton,
  defaultSize,
  defaultStyle,
  limits,
  parseLayout,
} from "@uptimehmi/model/screens.ts";
import { tags } from "@uptimehmi/model/tags.ts";
import { layout, page, styled, widget, withWidgets } from "@uptimehmi/model/testing.ts";

const motorParams = [
  { id: "running", name: "Running", type: "boolean", writable: false },
  { id: "cmd", name: "Run command", type: "boolean", writable: true },
  { id: "speed", name: "Speed", type: "number", writable: true },
];
const part = (
  id: string,
  kind: string,
  tag: string,
  x: number,
  y: number,
  w: number,
  h: number,
  fields = {},
) => styled({ id, kind, tag, label: id, layer: "base", x, y, w, h, ...fields });
const motor = {
  id: "motor",
  name: "Motor",
  width: 240,
  height: 160,
  params: motorParams,
  layers: [baseLayer],
  widgets: [
    part("state", "indicator", "$running", 0, 0, 120, 80),
    part("run", "button", "$cmd", 120, 0, 120, 80, { ...defaultButton, action: "toggle" }),
    part("setpoint", "setpoint", "$speed", 0, 80, 240, 80),
  ],
};
const instance = {
  id: "m1",
  kind: "component",
  tag: "",
  label: "Motor 1",
  layer: "process",
  x: 20,
  y: 20,
  w: 240,
  h: 160,
  style: defaultStyle,
  component: "motor",
  bindings: { running: "pump", cmd: "drain", speed: "speed" },
};
const full = (pages: unknown[], components: unknown[] = [], template: unknown = null) => ({
  pages,
  components,
  template,
});
const withMotor = (widgets: unknown[], components: unknown[] = [motor], extra = {}) =>
  full([{ ...page, widgets: widgets.map(styled), ...extra }], components);

test("components and instances round-trip", () => {
  const value = withMotor([
    instance,
    { ...instance, id: "m2", x: 300, bindings: { running: "drain", cmd: "pump", speed: "target" } },
  ]);
  assert.deepEqual(parseLayout(value), value);
  assert.notEqual(parseLayout(value).components[0], motor);
  assert.deepEqual(defaultSize.component, [240, 160]);
});

test("layouts saved before components and templates load with defaults", () => {
  const { useTemplate: _, ...oldPage } = page;
  const parsed = parseLayout({ pages: [oldPage] });
  assert.deepEqual(parsed, layout(page));
  assert.equal(parsed.pages[0].useTemplate, true);
});

test("instance bindings cover every parameter with a compatible tag", () => {
  const cases: [unknown, RegExp][] = [
    [{ running: "pump", cmd: "drain" }, /Bind every parameter of Motor on Overview/],
    [{ running: "pump", cmd: "drain", speed: "speed", extra: "pump" }, /Bind every parameter/],
    [null, /Bind every parameter/],
    [[], /Bind every parameter/],
    [
      { running: "missing", cmd: "drain", speed: "speed" },
      /Parameter Running of Motor on Overview needs a/,
    ],
    [{ running: "level", cmd: "drain", speed: "speed" }, /Parameter Running/],
    [{ running: "pump", cmd: "drain", speed: "level" }, /Parameter Speed/],
    [{ running: "pump", cmd: "drain", speed: 3 }, /Parameter Speed/],
    [{ running: "pump", cmd: "drain", speed: "$speed" }, /Parameter Speed/],
  ];
  for (const [bindings, message] of cases) {
    assert.throws(() => parseLayout(withMotor([{ ...instance, bindings }])), message);
  }
});

test("writable parameters need writable tags and read-only ones take any", () => {
  const pump = tags.find((t) => t.id === "pump")!;
  const readOnly = { ...pump, id: "ua_run", node: "ns=1;s=Run", writable: false };
  const blocked = withMotor([{ ...instance, bindings: { ...instance.bindings, cmd: "ua_run" } }]);
  assert.throws(() => parseLayout(blocked, [...tags, readOnly]), /Parameter Run command/);
  assert.deepEqual(parseLayout(blocked, [...tags, { ...readOnly, writable: true }]), blocked);
  const shown = withMotor([{ ...instance, bindings: { ...instance.bindings, running: "ua_run" } }]);
  assert.deepEqual(parseLayout(shown, [...tags, readOnly]), shown);
});

test("instances need a known component and no tag", () => {
  const cases: [object, RegExp][] = [
    [{ component: "missing" }, /A component widget on Overview needs a known component/],
    [{ component: null }, /known component/],
    [{ tag: "pump" }, /A component widget on Overview has no tag/],
    [{ extra: 1 }, /fields/],
  ];
  for (const [changes, message] of cases) {
    assert.throws(() => parseLayout(withMotor([{ ...instance, ...changes }])), message);
  }
});

test("component widgets bind to parameters of the right type and fit the box", () => {
  const cases: [unknown, RegExp][] = [
    [part("state", "setpoint", "$running", 0, 0, 120, 80), /binding on Motor/],
    [part("state", "indicator", "$unknown", 0, 0, 120, 80), /binding on Motor/],
    [part("state", "toggle", "$running", 0, 0, 120, 80), /binding on Motor/],
    [
      part("state", "indicator", "$running", 1200, 0, 120, 80),
      /Widgets on Motor must stay within 1000 px of the 240×160 screen/,
    ],
  ];
  for (const [w, message] of cases) {
    assert.throws(() => parseLayout(withMotor([], [{ ...motor, widgets: [w] }])), message);
  }
});

test("component widgets may still use concrete tags and parameter layers", () => {
  const concrete = {
    ...motor,
    layers: [{ ...baseLayer, tag: "$running" }],
    widgets: [...motor.widgets, part("level", "reading", "level", 0, 0, 100, 40)],
  };
  const value = withMotor([instance], [concrete]);
  assert.deepEqual(parseLayout(value), value);
});

const nested = (inner: string, bindings: Record<string, string> = {}) =>
  part(`use-${inner}`, "component", "", 0, 0, 100, 100, { component: inner, bindings });

test("components nest by passing their own parameters through and never contain themselves", () => {
  const skid = {
    id: "skid",
    name: "Skid",
    width: 400,
    height: 300,
    params: motorParams,
    layers: [baseLayer],
    widgets: [nested("motor", { running: "$running", cmd: "$cmd", speed: "$speed" })],
  };
  const value = withMotor([], [skid, motor]);
  assert.deepEqual(parseLayout(value), value);
  const wrong = {
    ...skid,
    widgets: [nested("motor", { running: "$running", cmd: "$running", speed: "$speed" })],
  };
  assert.throws(
    () => parseLayout(withMotor([], [wrong, motor])),
    /Parameter Run command of Motor on Skid/,
  );
  const selfish = {
    ...motor,
    widgets: [nested("motor", { running: "$running", cmd: "$cmd", speed: "$speed" })],
  };
  assert.throws(
    () => parseLayout(withMotor([], [selfish])),
    /Component Motor cannot contain itself/,
  );
  const a = { ...motor, id: "a", name: "A", params: [], widgets: [nested("b")] };
  const b = { ...motor, id: "b", name: "B", params: [], widgets: [nested("a")] };
  assert.throws(() => parseLayout(withMotor([], [a, b])), /cannot contain itself/);
});

test("component count, names, parameters and size are bounded", () => {
  const many = Array.from({ length: limits.components }, (_, i) => ({
    ...motor,
    id: `c${i}`,
    name: `C${i}`,
  }));
  assert.deepEqual(parseLayout(withMotor([], many)).components, many);
  assert.throws(
    () => parseLayout(withMotor([], [...many, { ...motor, id: "extra", name: "Extra" }])),
    new RegExp(`Use up to ${limits.components} components`),
  );
  assert.throws(
    () => parseLayout(withMotor([], [motor, { ...motor, id: "other", name: " MOTOR " }])),
    /Give each component a different name/,
  );
  assert.throws(() => parseLayout(withMotor([], [motor, { ...motor, name: "Other" }])), /ID/);
  const params = Array.from({ length: limits.params }, (_, i) => ({
    id: `p${i}`,
    name: `P${i}`,
    type: "number",
    writable: false,
  }));
  const roomy = { ...motor, params, widgets: [] };
  assert.deepEqual(parseLayout(withMotor([], [roomy])).components, [roomy]);
  const extra = { id: "x", name: "X", type: "number", writable: false };
  assert.throws(
    () => parseLayout(withMotor([], [{ ...roomy, params: [...params, extra] }])),
    new RegExp(`Use up to ${limits.params} parameters per component`),
  );
  for (const size of [{ width: 19 }, { height: 8001 }, { width: 240.5 }, { height: "160" }]) {
    assert.throws(
      () => parseLayout(withMotor([], [{ ...motor, ...size }])),
      /Component size must be/,
    );
  }
  assert.throws(() => parseLayout({ ...withMotor([]), components: null }), /components/);
});

test("component parameters are validated", () => {
  const cases: [object, RegExp][] = [
    [{ type: "string" }, /Parameter type must be number or boolean/],
    [{ writable: "yes" }, /Parameter writable must be true or false/],
    [{ name: " " }, /Parameter name/],
    [{ id: "two words" }, /ID/],
    [{ extra: 1 }, /fields/],
  ];
  for (const [param, message] of cases) {
    assert.throws(
      () =>
        parseLayout(
          withMotor([], [{ ...motor, params: [{ ...motorParams[0], ...param }], widgets: [] }]),
        ),
      message,
    );
  }
});

const header = part("header", "rect", "", 0, 0, 1024, 60);
const template = {
  width: 1024,
  height: 768,
  layers: [baseLayer],
  widgets: [
    header,
    part("home", "nav", "", 880, 10, 120, 40, { target: "overview", mode: "page" }),
    part("pump-lamp", "led", "pump", 20, 700, 60, 60),
  ],
};

test("the template round-trips and must fit every page that uses it", () => {
  const value = full([page], [], template);
  assert.deepEqual(parseLayout(value), value);
  const tall = full([{ ...page, height: 1600 }], [], { ...template, width: 1280 });
  assert.deepEqual(parseLayout(tall), tall);
  const small = full([{ ...page, width: 1000, widgets: [] }], [], template);
  assert.throws(
    () => parseLayout(small),
    /Overview is smaller than the 1024×768 template; turn its template off/,
  );
  const off = full([{ ...page, width: 1000, useTemplate: false, widgets: [] }], [], template);
  assert.deepEqual(parseLayout(off), off);
});

test("template size, bindings and shape are validated; the page switch is a boolean", () => {
  const cases: [unknown, RegExp][] = [
    [{ ...template, width: 319 }, /Template width must be 320–3840 pixels/],
    [{ ...template, height: 8001 }, /Template height must be 240–8000 pixels/],
    [{ ...template, widgets: [part("lamp", "led", "level", 0, 0, 60, 60)] }, /binding on Template/],
    [
      { ...template, widgets: [part("wide", "rect", "", 0, 0, 2025, 60)] },
      /Widgets on Template must stay/,
    ],
    [{ ...template, layers: [] }, /layers per template/],
    [{ ...template, extra: 1 }, /fields/],
    [[], /fields/],
  ];
  for (const [bad, message] of cases)
    assert.throws(() => parseLayout(full([page], [], bad)), message);
  for (const useTemplate of [null, 1, "true"]) {
    assert.throws(
      () => parseLayout(layout({ ...page, useTemplate })),
      /Page template switch must be true or false/,
    );
  }
  const holding = full([page], [motor], { ...template, widgets: [{ ...instance, layer: "base" }] });
  assert.deepEqual(parseLayout(holding), holding);
});

test("reflow pages and per-widget reflow options round-trip; old styles parse unchanged", () => {
  const styleOf = (style: object) =>
    parseLayout(withWidgets({ ...widget, style })).pages[0].widgets[0].style;
  const reflowing = layout({ ...page, scaling: "reflow" });
  assert.deepEqual(parseLayout(reflowing), reflowing);
  assert.throws(
    () => parseLayout(layout({ ...page, scaling: "stack" })),
    /^Error: Page scaling must be fit-width, fit, fixed, reflow$/,
  );
  const input = withWidgets({
    ...widget,
    style: { ...defaultStyle, hideOn: ["tablet", "phone"], span: "full" },
  });
  assert.deepEqual(parseLayout(input), input);
  assert.deepEqual(styleOf({ ...defaultStyle, hideOn: ["phone", "tablet"] }), {
    ...defaultStyle,
    hideOn: ["tablet", "phone"],
  });
  assert.deepEqual(styleOf({ ...defaultStyle, hideOn: [], span: "auto" }), defaultStyle);
  assert.deepEqual(styleOf(defaultStyle), defaultStyle);
  for (const hideOn of [["phone", "phone"], ["desktop"], "phone", null, [1]]) {
    assert.throws(
      () => styleOf({ ...defaultStyle, hideOn }),
      /^Error: Hide on must list tablet, phone at most once each$/,
    );
  }
  for (const span of ["", "half", null, 2]) {
    assert.throws(
      () => styleOf({ ...defaultStyle, span }),
      /^Error: Reflow width must be auto, full$/,
    );
  }
});

const speeds = [
  { value: 20, label: "Slow" },
  { value: 70, label: "Normal" },
];
const inputBox = { label: "Input", layer: "process", x: 20, w: 240, h: 30 };
const inputs = [
  { ...inputBox, id: "pick", kind: "dropdown", tag: "speed", y: 20, options: speeds },
  {
    ...inputBox,
    id: "segs",
    kind: "segmented",
    tag: "pump",
    y: 80,
    options: [
      { value: 0, label: "Off" },
      { value: 1, label: "On" },
    ],
  },
  { ...inputBox, id: "step", kind: "stepper", tag: "target", y: 140, step: 0.5 },
  { ...inputBox, id: "text", kind: "textinput", tag: "speed", y: 200 },
  { ...inputBox, id: "recipe", kind: "recipe", tag: "", y: 260, confirm: true },
] as const;

test("input widgets and the preset picker round-trip; option labels are trimmed", () => {
  assert.equal(limits.options, 16);
  assert.deepEqual(parseLayout(withWidgets(...inputs)), withWidgets(...inputs));
  const trimmed = parseLayout(
    withWidgets({ ...inputs[0], options: [{ value: 20, label: "  Slow " }] }),
  ).pages[0].widgets[0];
  assert.deepEqual("options" in trimmed && trimmed.options, [{ value: 20, label: "Slow" }]);
  const full = {
    ...inputs[0],
    options: Array.from({ length: limits.options }, (_, n) => ({ value: n, label: `S${n}` })),
  };
  assert.deepEqual(parseLayout(withWidgets(full)), withWidgets(full));
});

test("input widgets reject bad bindings and fields like the station does", () => {
  const strip = <T extends object>(w: T, key: string) =>
    Object.fromEntries(Object.entries(w).filter(([k]) => k !== key));
  const many = Array.from({ length: 17 }, (_, n) => ({ value: n, label: "x" }));
  for (const [bad, message] of [
    [{ ...inputs[0], tag: "level" }, /binding/],
    [{ ...inputs[0], tag: "" }, /binding/],
    [{ ...inputs[2], tag: "pump" }, /binding/],
    [{ ...inputs[3], tag: "drain" }, /binding/],
    [{ ...inputs[0], options: null }, /options/],
    [{ ...inputs[0], options: many }, /^Error: Use up to 16 options$/],
    [
      { ...inputs[0], options: [...speeds, { value: 20, label: "Again" }] },
      /^Error: Option values must be different finite numbers$/,
    ],
    [{ ...inputs[0], options: [{ value: true, label: "On" }] }, /different finite/],
    [{ ...inputs[0], options: [{ value: 20, label: "" }] }, /Option label/],
    [{ ...inputs[0], options: [{ value: 20 }] }, /fields/],
    [
      { ...inputs[1], options: [{ value: 2, label: "Two" }] },
      /^Error: Options for an on\/off tag use the values 0 and 1$/,
    ],
    [{ ...inputs[2], step: 0 }, /^Error: Stepper step must be a positive number$/],
    [{ ...inputs[2], step: "1" }, /positive/],
    [strip(inputs[2], "step"), /fields/],
    [{ ...inputs[3], step: 1 }, /fields/],
    [{ ...inputs[4], tag: "speed" }, /has no tag/],
    [{ ...inputs[4], confirm: 1 }, /^Error: Preset picker confirm must be true or false$/],
    [strip(inputs[4], "confirm"), /fields/],
  ] as const)
    assert.throws(() => parseLayout(withWidgets(bad)), message);
});

test("new input widgets start compact with defaults that parse", () => {
  for (const kind of ["dropdown", "segmented", "stepper", "textinput", "recipe"] as const) {
    assert.ok(variantKinds.includes(kind) && compactByDefault.includes(kind), kind);
    const created = createWidget(kind, emptySource, { ...page, widgets: [] }, "process");
    assert.deepEqual(parseLayout(withWidgets(created)).pages[0].widgets[0], created, kind);
  }
  const preset = createWidget("recipe", emptySource, { ...page, widgets: [] }, "process");
  assert.deepEqual([preset.tag, "confirm" in preset && preset.confirm], ["", true]);
});
