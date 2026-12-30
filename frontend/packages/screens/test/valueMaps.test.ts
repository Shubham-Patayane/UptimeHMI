import assert from "node:assert/strict";
import { test } from "vitest";
import {
  builtinValueMaps,
  loadValueMaps,
  lookupValueMap,
} from "@uptimehmi/screens/layout/valueMaps.ts";

const text = (id: string, raw: number) => lookupValueMap(builtinValueMaps, id, raw)?.text;

test("matches exact values, rounding the raw reading first", () => {
  assert.equal(text("motor-state", 1), "Running");
  assert.equal(text("motor-state", 2.4), "Fault");
  assert.equal(text("motor-state", 2.6), "Starting");
  assert.deepEqual(lookupValueMap(builtinValueMaps, "alarm-level", 2), {
    value: 2,
    text: "Critical",
    color: "#dc2626",
  });
});

test("falls back to the nearest lower threshold", () => {
  assert.equal(text("valve-state", 30), "Closed");
  assert.equal(text("valve-state", 75), "Throttling");
  assert.equal(text("valve-state", 99.4), "Throttling");
});

test("returns undefined for a missing map", () => {
  assert.equal(lookupValueMap(builtinValueMaps, "no-such-map", 1), undefined);
  assert.equal(lookupValueMap([], "motor-state", 1), undefined);
});

test("handles out-of-range values", () => {
  assert.equal(text("valve-state", -10), undefined);
  assert.equal(text("valve-state", 250), "Open");
  assert.equal(text("motor-state", 42), "Starting");
  assert.equal(text("motor-state", Number.NaN), undefined);
  assert.equal(text("motor-state", Number.POSITIVE_INFINITY), undefined);
});

test("loadValueMaps falls back to independent copies of the presets without storage", () => {
  const maps = loadValueMaps();
  assert.deepEqual(maps, builtinValueMaps);
  assert.notEqual(maps[0], builtinValueMaps[0]);
});
