import assert from "node:assert/strict";
import { test } from "vitest";
import { thresholdOps, type ThresholdRule } from "@uptimehmi/model/screens.ts";
import { evaluateThresholds } from "@uptimehmi/screens/layout/thresholds.ts";

const red = "#dc2626";
const amber = "#d97706";
const green = "#16a34a";

const colorOf = (rules: ThresholdRule[], value: number | boolean | string | undefined) =>
  evaluateThresholds(rules, value)?.color;

test("exposes the five operators in order", () => {
  assert.deepEqual([...thresholdOps], [">=", ">", "<=", "<", "=="]);
});

test("evaluates each operator at, above and below the limit", () => {
  const at = (op: ThresholdRule["op"]) =>
    [9, 10, 11].map((v) => colorOf([{ op, value: 10, color: red }], v) ?? null);
  assert.deepEqual(at(">="), [null, red, red]);
  assert.deepEqual(at(">"), [null, null, red]);
  assert.deepEqual(at("<="), [red, red, null]);
  assert.deepEqual(at("<"), [red, null, null]);
  assert.deepEqual(at("=="), [null, red, null]);
});

test("equality tolerates floating point noise only", () => {
  const rules: ThresholdRule[] = [{ op: "==", value: 0.3, color: green }];
  assert.equal(colorOf(rules, 0.1 + 0.2), green);
  assert.equal(colorOf(rules, 0.3 + 1e-6), undefined);
});

test("the first matching rule wins", () => {
  const rules: ThresholdRule[] = [
    { op: ">=", value: 90, color: red, blink: true },
    { op: ">=", value: 70, color: amber },
    { op: "<", value: 70, color: green },
  ];
  assert.deepEqual(evaluateThresholds(rules, 95), { color: red, blink: true, fill: false });
  assert.deepEqual(evaluateThresholds(rules, 75), { color: amber, blink: false, fill: false });
  assert.deepEqual(evaluateThresholds(rules, 10), { color: green, blink: false, fill: false });
  assert.deepEqual(evaluateThresholds([...rules].reverse(), 95), {
    color: amber,
    blink: false,
    fill: false,
  });
  assert.deepEqual(evaluateThresholds([{ op: ">=", value: 1, color: red, fill: true }], 3), {
    color: red,
    blink: false,
    fill: true,
  });
});

test("on/off values compare as 1 and 0, so a rule can fill a widget while a fault is on", () => {
  const rules: ThresholdRule[] = [{ op: "==", value: 1, color: red, fill: true }];
  assert.deepEqual(evaluateThresholds(rules, true), { color: red, blink: false, fill: true });
  assert.equal(evaluateThresholds(rules, false), null);
  assert.equal(colorOf([{ op: "<", value: 1, color: green }], false), green);
});

test("returns null when nothing matches or the value is not a finite number", () => {
  const rules: ThresholdRule[] = [{ op: ">", value: 0, color: red }];
  assert.equal(evaluateThresholds(rules, -1), null);
  assert.equal(evaluateThresholds(undefined, 5), null);
  assert.equal(evaluateThresholds([], 5), null);
  for (const value of [
    undefined,
    false,
    "5",
    "",
    Number.NaN,
    Number.POSITIVE_INFINITY,
    Number.NEGATIVE_INFINITY,
  ])
    assert.equal(evaluateThresholds(rules, value), null, `value ${String(value)}`);
});
