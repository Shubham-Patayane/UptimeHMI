import assert from "node:assert/strict";
import { test } from "vitest";
import { mapWidgetTags, widgetTags } from "@uptimehmi/screens/layout/components.ts";
import { createWidget } from "@uptimehmi/screens/layout/createWidget.ts";
import { optionVars, stateWords } from "@uptimehmi/screens/layout/variants.ts";
import { emptySource } from "@uptimehmi/model/opc.ts";
import {
  defaultStyle,
  limits,
  parseLayout,
  styleIcons,
  styleOptionDefaults,
} from "@uptimehmi/model/screens.ts";
import { page, widget, withWidgets } from "@uptimehmi/model/testing.ts";

test("display options round-trip when changed and are left out at their defaults", () => {
  const styleOf = (style: object) =>
    parseLayout(withWidgets({ ...widget, style })).pages[0].widgets[0].style;
  const options = {
    font: "condensed",
    valueSize: "xl",
    decimals: 0,
    showUnit: false,
    labelPosition: "bottom",
    align: "start",
    sparkline: true,
    format: "duration",
  };
  const input = withWidgets({ ...widget, style: { ...defaultStyle, ...options } });
  assert.deepEqual(parseLayout(input), input);
  assert.deepEqual(styleOf({ ...defaultStyle, ...styleOptionDefaults }), defaultStyle);
  assert.deepEqual(styleOf({ ...defaultStyle, decimals: 6 }), { ...defaultStyle, decimals: 6 });
  const bad: Array<[string, unknown, RegExp]> = [
    ...["", "Inter", "serif", null, 1].map((v): [string, unknown, RegExp] => [
      "font",
      v,
      /^Error: Widget font must be theme, inter, mono, condensed, roboto, plex, grotesk, barlow, jetbrains$/,
    ]),
    ...["", "Duration", "time", null, 1].map((v): [string, unknown, RegExp] => [
      "format",
      v,
      /^Error: Value format must be number, duration$/,
    ]),
    ...["", "xxl", "L", null, 2].map((v): [string, unknown, RegExp] => [
      "valueSize",
      v,
      /^Error: Value size must be auto, sm, md, lg, xl$/,
    ]),
    ...[-1, 7, 1.5, "2", "Auto", null, true].map((v): [string, unknown, RegExp] => [
      "decimals",
      v,
      /^Error: Decimals must be auto or 0–6$/,
    ]),
    ...["yes", 1, null].map((v): [string, unknown, RegExp] => [
      "showUnit",
      v,
      /^Error: Show unit must be true or false$/,
    ]),
    ...["hidden", "left", null].map((v): [string, unknown, RegExp] => [
      "labelPosition",
      v,
      /^Error: Label position must be top, bottom$/,
    ]),
    ...["left", "middle", null].map((v): [string, unknown, RegExp] => [
      "align",
      v,
      /^Error: Value alignment must be start, center, end$/,
    ]),
    ...["yes", 0, null].map((v): [string, unknown, RegExp] => [
      "sparkline",
      v,
      /^Error: Sparkline must be true or false$/,
    ]),
  ];
  for (const [key, value, message] of bad) {
    assert.throws(
      () => styleOf({ ...defaultStyle, [key]: value }),
      (e: Error) => message.test(String(e)),
    );
  }
});

test("display options travel as CSS variables; defaults set none", () => {
  assert.deepEqual(optionVars(defaultStyle), {});
  assert.deepEqual(optionVars({ font: "theme", valueSize: "auto" }), {});
  assert.deepEqual(
    optionVars({
      font: "mono",
      valueSize: "lg",
      showUnit: false,
      labelPosition: "bottom",
      align: "end",
      sparkline: true,
      decimals: 2,
    }),
    {
      "--item-font": "var(--mono)",
      "--value-size": "36px",
      "--value-k": "1.3",
      "--unit-display": "none",
      "--head-order": "1",
      "--value-align": "end",
    },
  );
});

test("icons, full rings, on/off words and filled buttons round-trip and are left out at their defaults", () => {
  const styleOf = (style: object) =>
    parseLayout(withWidgets({ ...widget, style })).pages[0].widgets[0].style;
  const options = { icon: "droplet", ring: true, onText: "Ready", offText: "Busy", filled: true };
  const input = withWidgets({ ...widget, style: { ...defaultStyle, ...options } });
  assert.deepEqual(parseLayout(input), input);
  assert.deepEqual(
    styleOf({ ...defaultStyle, icon: "", ring: false, onText: "", offText: "", filled: false }),
    defaultStyle,
  );
  for (const icon of styleIcons) assert.equal(styleOf({ ...defaultStyle, icon })?.icon, icon);
  const longest = "x".repeat(limits.stateText);
  assert.equal(styleOf({ ...defaultStyle, onText: longest })?.onText, longest);
  const bad: Array<[string, unknown, RegExp]> = [
    ...["Droplet", "heart", null, 1].map((v): [string, unknown, RegExp] => [
      "icon",
      v,
      /^Error: Widget icon must be empty or one of the listed icons$/,
    ]),
    ...["yes", 1, null].map((v): [string, unknown, RegExp] => [
      "ring",
      v,
      /^Error: Full ring must be true or false$/,
    ]),
    ...[longest + "x", "a\nb", null, 1].map((v): [string, unknown, RegExp] => [
      "onText",
      v,
      /^Error: On and off text must be up to 24 printable characters$/,
    ]),
    ["offText", false, /^Error: On and off text must be up to 24 printable characters$/],
    ...["yes", 0, null].map((v): [string, unknown, RegExp] => [
      "filled",
      v,
      /^Error: Filled must be true or false$/,
    ]),
  ];
  for (const [key, value, message] of bad) {
    assert.throws(
      () => styleOf({ ...defaultStyle, [key]: value }),
      (e: Error) => message.test(String(e)),
    );
  }
  assert.deepEqual(stateWords(undefined), ["On", "Off"]);
  assert.deepEqual(stateWords({ onText: "Ready", offText: "" }), ["Ready", "Off"]);
});

test("bar charts keep up to 12 numeric bars with a label and colour each", () => {
  const made = createWidget("barchart", emptySource, { ...page, widgets: [] }, "process");
  assert.deepEqual(made, {
    kind: "barchart",
    tag: "",
    layer: "process",
    w: 480,
    h: 280,
    style: defaultStyle,
    bars: [],
    max: 0,
    id: made.id,
    label: "Bar chart",
    x: made.x,
    y: made.y,
  });
  const chart = {
    ...made,
    bars: [
      { tag: "temperature", label: "Temperature", color: "#e5534b" },
      { tag: "level", label: "", color: "" },
    ],
  };
  const input = withWidgets(chart);
  assert.deepEqual(parseLayout(input), input);
  assert.deepEqual(parseLayout(withWidgets({ ...chart, max: 250 })).pages[0].widgets[0], {
    ...chart,
    max: 250,
  });
  assert.deepEqual(
    parseLayout(withWidgets({ ...chart, bars: [{ tag: "flow", label: "  Flow  ", color: "" }] }))
      .pages[0].widgets[0],
    { ...chart, bars: [{ tag: "flow", label: "Flow", color: "" }] },
  );
  assert.deepEqual(widgetTags(chart), ["temperature", "level"]);
  assert.deepEqual(widgetTags(mapWidgetTags(chart, (id) => (id === "level" ? "flow" : id))), [
    "temperature",
    "flow",
  ]);
  const bar = { tag: "flow", label: "", color: "" };
  for (const [change, message] of [
    [{ bars: Array(limits.chartBars + 1).fill(bar) }, /^Error: Use up to 12 chart bars$/],
    [{ bars: "temp" }, /^Error: Use up to 12 chart bars$/],
    [{ bars: [{ ...bar, tag: "missing" }] }, /^Error: Each chart bar needs a known numeric tag$/],
    [{ bars: [{ ...bar, tag: "pump" }] }, /^Error: Each chart bar needs a known numeric tag$/],
    [
      { bars: [{ ...bar, label: "x".repeat(limits.label + 1) }] },
      /^Error: Chart bar labels must be up to 48 printable/,
    ],
    [{ bars: [{ ...bar, color: "red" }] }, /^Error: Chart bar colors must be empty or #rrggbb$/],
    [{ max: -1 }, /^Error: Chart maximum must be 0 \(automatic\) or a positive number$/],
    [{ max: Infinity }, /^Error: Chart maximum must be 0 \(automatic\) or a positive number$/],
  ] as Array<[object, RegExp]>) {
    assert.throws(() => parseLayout(withWidgets({ ...chart, ...change })), message);
  }
  assert.throws(() => parseLayout(withWidgets({ ...chart, bars: [{ ...bar, extra: 1 }] })));
  assert.throws(() => parseLayout(withWidgets({ ...chart, tag: "temp" })));
  const { max: _, ...noMax } = chart;
  assert.throws(() => parseLayout(withWidgets(noMax)));
});

test("threshold limits that fill round-trip and are left out while off", () => {
  const ruleOf = (rule: object) =>
    parseLayout(withWidgets({ ...widget, style: { ...defaultStyle, thresholds: [rule] } })).pages[0]
      .widgets[0].style?.thresholds;
  const rule = { op: ">=", value: 80, color: "#e5534b" };
  assert.deepEqual(ruleOf({ ...rule, fill: true }), [{ ...rule, fill: true }]);
  assert.deepEqual(ruleOf({ ...rule, fill: false, blink: true }), [{ ...rule, blink: true }]);
  for (const fill of ["yes", 1, null]) {
    assert.throws(() => ruleOf({ ...rule, fill }), /^Error: Threshold fill must be true or false$/);
  }
});
