import assert from "node:assert/strict";
import { test } from "vitest";
import {
  decimalsFor,
  formatDuration,
  formatValue,
  withDecimals,
  withFormat,
} from "@uptimehmi/screens/layout/format.ts";
import { virtualSignals } from "@uptimehmi/model/virtual.ts";

const range = (min: number, max: number, decimals?: number) => ({
  min,
  max,
  ...(decimals === undefined ? {} : { decimals }),
});

test("whole numbers stay whole; the display span picks the decimals of the rest", () => {
  assert.equal(formatValue(range(0, 40), 24), "24");
  assert.equal(formatValue(range(0, 1_000_000), 18342), "18342");
  assert.equal(formatValue(range(0, 100), 89.5674), "89.6");
  assert.equal(formatValue(range(10, 90), 45.9499), "45.9");
  assert.equal(formatValue(range(-15, 35), 3.50063), "3.5");
  assert.equal(formatValue(range(0, 6), 3.46885), "3.47");
  assert.equal(formatValue(range(0, 2), 1.2), "1.20");
  assert.equal(formatValue(range(0, 0.5), 0.123456), "0.123");
  assert.equal(formatValue(range(0, 12), 9.62016), "9.6");
  assert.equal(formatValue(range(0, 9.5), 9.62016), "9.62");
});

test("an explicit decimals setting wins, also for whole numbers", () => {
  assert.equal(formatValue(range(0, 20, 2), 8.4), "8.40");
  assert.equal(formatValue(range(0, 100, 1), 50), "50.0");
  assert.equal(formatValue(range(0, 7200, 0), 2561.4), "2561");
  assert.equal(decimalsFor(range(0, 1, 3), 1), 3);
});

test("a widget's decimals override the tag's and leave the tag untouched when unset", () => {
  const tag = range(0, 100, 1);
  assert.equal(formatValue(withDecimals(tag, 3), 58.37), "58.370");
  assert.equal(formatValue(withDecimals(range(0, 6), 0), 3.47), "3");
  assert.equal(withDecimals(tag, undefined), tag);
  assert.equal(tag.decimals, 1);
});

test("rounding never shows negative zero; non-numbers read as text", () => {
  assert.equal(formatValue(range(-10, 40), -0.02), "0.0");
  assert.equal(formatValue(range(-10, 40), -0.26), "-0.3");
  assert.equal(formatValue(range(0, 1), true), "On");
  assert.equal(formatValue(range(0, 1), false), "Off");
  assert.equal(formatValue(range(0, 1), undefined), "—");
  assert.equal(formatValue(range(0, 1), Number.NaN), "—");
});

test("durations read seconds as m:ss below an hour and h:mm from an hour up", () => {
  const duration = { ...range(0, 86_400), format: "duration" as const };
  for (const [seconds, text] of [
    [0, "0:00"],
    [9.9, "0:09"],
    [134, "2:14"],
    [3599, "59:59"],
    [3600, "1:00"],
    [8040, "2:14"],
    [90_061, "25:01"],
    [-0.5, "0:00"],
    [-134, "-2:14"],
  ] as const)
    assert.equal(formatValue(duration, seconds), text, String(seconds));
  assert.equal(formatDuration(134), "2:14");
  assert.equal(formatValue(duration, true), "On");
  assert.equal(formatValue(duration, Number.NaN), "—");
  const tag = { ...range(0, 100), unit: "s" };
  assert.deepEqual(withFormat(tag, "duration"), { ...tag, unit: "", format: "duration" });
  assert.equal(withFormat(tag, "number"), tag);
  assert.equal(withFormat(tag, undefined), tag);
});

test("calculated tags carry their decimals into the tag catalog", () => {
  const calc = {
    id: "calc_kwh",
    label: "Energy",
    unit: "kWh",
    type: "number" as const,
    min: 0,
    max: 20,
    expression: "1",
  };
  const [fixed, automatic] = virtualSignals([{ ...calc, decimals: 2 }, calc]);
  assert.equal(formatValue(fixed, 8.4), "8.40");
  assert.equal("decimals" in automatic, false);
});
