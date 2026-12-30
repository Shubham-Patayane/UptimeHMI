import assert from "node:assert/strict";
import { test } from "vitest";
import { createWidget } from "@uptimehmi/screens/layout/createWidget.ts";
import {
  compactByDefault,
  expressionKind,
  newStyle,
  stateKinds,
  variantKinds,
  variantOf,
  variantsFor,
  variantVars,
} from "@uptimehmi/screens/layout/variants.ts";
import { emptySource } from "@uptimehmi/model/opc.ts";
import {
  defaultSize,
  defaultStyle,
  limits,
  parseLayout,
  variants,
} from "@uptimehmi/model/screens.ts";
import { page, widget, withWidgets } from "@uptimehmi/model/testing.ts";

test("readings carry an optional value map id; styles saved without one get an empty map", () => {
  const style = { ...defaultStyle, valueMap: "motor-state" };
  const input = withWidgets({ ...widget, style });
  assert.deepEqual(parseLayout(input), input);
  const { valueMap: _, ...legacy } = style;
  assert.equal(
    parseLayout(withWidgets({ ...widget, style: legacy })).pages[0].widgets[0].style?.valueMap,
    "",
  );
  for (const valueMap of ["two words", "-lead", "a".repeat(65), null, 3]) {
    assert.throws(
      () => parseLayout(withWidgets({ ...widget, style: { ...style, valueMap } })),
      /Value map must be an id or empty/,
    );
  }
});

test("widget styles carry a bounded expression; styles saved without one get an empty expression", () => {
  const style = { ...defaultStyle, expression: 'level > 80 ? "High" : "OK"' };
  const input = withWidgets({ ...widget, style });
  assert.deepEqual(parseLayout(input), input);
  const long = withWidgets({
    ...widget,
    style: { ...style, expression: "x".repeat(limits.expression) },
  });
  assert.deepEqual(parseLayout(long), long);
  const { expression: _, ...legacy } = style;
  assert.equal(
    parseLayout(withWidgets({ ...widget, style: legacy })).pages[0].widgets[0].style?.expression,
    "",
  );
  for (const expression of ["x".repeat(limits.expression + 1), "a\nb", null, 3]) {
    assert.throws(
      () => parseLayout(withWidgets({ ...widget, style: { ...style, expression } })),
      /Expression/,
    );
  }
});

test("widget styles choose a variant, size, accent and state text; older styles keep the card look", () => {
  assert.deepEqual(
    [defaultStyle.variant, defaultStyle.size, defaultStyle.accent, defaultStyle.showState],
    ["card", "md", "", true],
  );
  for (const variant of ["card", "compact", "bare"]) {
    for (const size of ["sm", "md", "lg"]) {
      const input = withWidgets({
        ...widget,
        style: { ...defaultStyle, variant, size, accent: "#a1B2c3", showState: false },
      });
      assert.deepEqual(parseLayout(input), input);
    }
  }
  const {
    variant: _v,
    size: _s,
    accent: _a,
    showState: _t,
    valueMap: _m,
    expression: _e,
    ...legacy
  } = defaultStyle;
  assert.deepEqual(
    parseLayout(withWidgets({ ...widget, style: legacy })).pages[0].widgets[0].style,
    defaultStyle,
  );
  const bad: Array<[string, unknown, RegExp]> = [
    ...["", "Card", "slim", null, 1].map((v): [string, unknown, RegExp] => [
      "variant",
      v,
      /^Error: Widget variant must be card, compact, bare, tile, pill, status$/,
    ]),
    ...["", "xl", "M", null, 2].map((v): [string, unknown, RegExp] => [
      "size",
      v,
      /^Error: Widget size must be sm, md, lg$/,
    ]),
    ...["red", "#fff", "transparent", null, 0].map((v): [string, unknown, RegExp] => [
      "accent",
      v,
      /^Error: Accent color must be empty or #rrggbb$/,
    ]),
    ...["yes", 1, null].map((v): [string, unknown, RegExp] => [
      "showState",
      v,
      /^Error: Show state must be true or false$/,
    ]),
  ];
  for (const [key, value, message] of bad) {
    assert.throws(
      () => parseLayout(withWidgets({ ...widget, style: { ...defaultStyle, [key]: value } })),
      (e: Error) => message.test(String(e)),
    );
  }
});

test("tiles are for readings and pills for indicators; elsewhere they fall back to the card", () => {
  const tile = { ...defaultStyle, variant: "tile" as const };
  const pill = { ...defaultStyle, variant: "pill" as const };
  assert.equal(variantOf({ kind: "reading", style: tile }), "tile");
  assert.equal(variantOf({ kind: "toggle", style: tile }), "card");
  assert.equal(variantOf({ kind: "indicator", style: pill }), "pill");
  assert.equal(variantOf({ kind: "reading", style: pill }), "card");
  assert.deepEqual(variantsFor("reading", variants), ["card", "compact", "bare", "tile", "status"]);
  assert.deepEqual(variantsFor("indicator", variants), [
    "card",
    "compact",
    "bare",
    "pill",
    "status",
  ]);
  const status = { ...defaultStyle, variant: "status" as const };
  assert.equal(variantOf({ kind: "indicator", style: status }), "status");
  assert.equal(variantOf({ kind: "reading", style: status }), "status");
  assert.equal(variantOf({ kind: "toggle", style: status }), "card");
  assert.equal(expressionKind({ kind: "indicator", style: status }), true);
  assert.equal(expressionKind({ kind: "indicator", style: defaultStyle }), false);
  assert.equal(expressionKind({ kind: "reading", style: defaultStyle }), true);
  assert.deepEqual(variantsFor("toggle", variants), ["card", "compact", "bare"]);
  assert.deepEqual(variantVars({ kind: "reading", style: tile }), {
    "--item-pad": "0",
    "--item-shadow": "none",
    "--item-fill": "transparent",
    "--item-stroke": "transparent",
  });
  const input = withWidgets({ ...widget, style: { ...tile, icon: "gauge" } });
  assert.deepEqual(parseLayout(input), input);
});

test("new controls start compact and small; other kinds and saved widgets keep the card", () => {
  const blank = { ...page, widgets: [] };
  for (const kind of compactByDefault) {
    const made = createWidget(kind, emptySource, blank, "process");
    assert.equal(made.style?.variant, "compact", kind);
    assert.ok(made.h <= 30 && made.w <= 260, kind);
  }
  assert.deepEqual(defaultSize.toggle, [180, 30]);
  for (const kind of ["gauge", "reading", "bar", "trend", "tank"] as const) {
    assert.deepEqual(createWidget(kind, emptySource, blank, "process").style, defaultStyle);
  }
  assert.deepEqual(newStyle("toggle"), { ...defaultStyle, variant: "compact" });
  assert.ok(compactByDefault.every((kind) => variantKinds.includes(kind)));
  assert.ok(stateKinds.every((kind) => variantKinds.includes(kind)));
  const compactToggle = {
    ...widget,
    kind: "toggle",
    tag: "pump",
    x: 20,
    y: 20,
    w: 160,
    h: 30,
    style: newStyle("toggle"),
  };
  assert.deepEqual(parseLayout(withWidgets(compactToggle)), withWidgets(compactToggle));
});

test("variants apply only to kinds that support them and travel to the box as CSS variables", () => {
  const style = { ...defaultStyle, variant: "bare" as const };
  assert.equal(variantOf({ kind: "toggle", style }), "bare");
  assert.equal(variantOf({ kind: "gauge", style }), "card");
  assert.equal(variantOf({ kind: "toggle" }), "card");
  assert.deepEqual(variantVars({ kind: "toggle", style: defaultStyle }), {});
  assert.deepEqual(variantVars({ kind: "gauge", style }), {});
  assert.deepEqual(
    variantVars({
      kind: "toggle",
      style: { ...defaultStyle, variant: "compact", size: "lg", accent: "#123456" },
    }),
    { "--item-accent": "#123456", "--item-scale": "1.25", "--item-pad": "0 10px" },
  );
  assert.deepEqual(variantVars({ kind: "led", style }), {
    "--item-pad": "0",
    "--item-shadow": "none",
    "--item-fill": "transparent",
    "--item-stroke": "transparent",
  });
  assert.deepEqual(variantVars({ kind: "led", style: { ...style, fill: "#000000", size: "sm" } }), {
    "--item-scale": "0.85",
    "--item-pad": "0",
    "--item-shadow": "none",
    "--item-stroke": "transparent",
  });
});
