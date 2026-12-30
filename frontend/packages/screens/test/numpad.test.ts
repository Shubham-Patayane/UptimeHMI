import assert from "node:assert/strict";
import { test } from "vitest";
import {
  applyNumpadKey,
  numpadKeyFromKeyboard,
  validateNumpadValue,
  type NumpadKey,
} from "@uptimehmi/screens/widgets/numpadLogic.ts";

const type = (keys: NumpadKey[], start = "") => keys.reduce(applyNumpadKey, start);

test("appends digits and replaces a lone leading zero", () => {
  assert.equal(type(["1", "2", "3"]), "123");
  assert.equal(type(["0", "0", "7"]), "7");
  assert.equal(type(["±", "0", "5"]), "-5");
});

test("allows only one decimal point and prefixes a bare point with zero", () => {
  assert.equal(type(["."]), "0.");
  assert.equal(type(["1", ".", "5", ".", "2"]), "1.52");
  assert.equal(type(["±", ".", "5"]), "-0.5");
  assert.equal(type(["0", ".", "0", "5"]), "0.05");
});

test("toggles a leading minus without touching the digits", () => {
  assert.equal(type(["4", "2", "±"]), "-42");
  assert.equal(type(["4", "2", "±", "±"]), "42");
  assert.equal(type(["±"]), "-");
  assert.equal(type(["±", "±"]), "");
});

test("backspace and clear", () => {
  assert.equal(type(["1", "2", "⌫"]), "1");
  assert.equal(type(["⌫"]), "");
  assert.equal(type(["±", "3", "⌫"]), "");
  assert.equal(type(["9", ".", "5", "C"]), "");
});

test("caps the entry length", () => {
  const long = "1".repeat(16);
  assert.equal(applyNumpadKey(long, "2"), long);
  assert.equal(applyNumpadKey(long, "."), long);
  assert.equal(applyNumpadKey(long, "⌫"), "1".repeat(15));
});

test("validates values inside the range, inclusive", () => {
  assert.deepEqual(validateNumpadValue("12.5", 0, 100), { ok: true, value: 12.5 });
  assert.deepEqual(validateNumpadValue("0", 0, 100), { ok: true, value: 0 });
  assert.deepEqual(validateNumpadValue("100", 0, 100), { ok: true, value: 100 });
  assert.deepEqual(validateNumpadValue("-0.5", -1, 1), { ok: true, value: -0.5 });
  assert.deepEqual(validateNumpadValue("3.", 0, 10), { ok: true, value: 3 });
});

test("rejects empty, partial and out-of-range entries with a reason", () => {
  for (const raw of ["", "-", ".", "  "])
    assert.deepEqual(validateNumpadValue(raw, 0, 10), { ok: false, reason: "Enter a value" });
  assert.deepEqual(validateNumpadValue("-1", 0, 10), { ok: false, reason: "Below minimum (0)" });
  assert.deepEqual(validateNumpadValue("10.01", 0, 10), {
    ok: false,
    reason: "Above maximum (10)",
  });
  assert.equal(validateNumpadValue("1.2.3", 0, 10).ok, false);
});

test("maps physical keyboard keys to numpad keys", () => {
  assert.equal(numpadKeyFromKeyboard("7"), "7");
  assert.equal(numpadKeyFromKeyboard("."), ".");
  assert.equal(numpadKeyFromKeyboard("-"), "±");
  assert.equal(numpadKeyFromKeyboard("Backspace"), "⌫");
  assert.equal(numpadKeyFromKeyboard("a"), undefined);
  assert.equal(numpadKeyFromKeyboard("Enter"), undefined);
});
