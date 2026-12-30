import assert from "node:assert/strict";
import { test } from "vitest";
import { evaluateExpression } from "@uptimehmi/screens/layout/expressions.ts";

const tags = { level: 72.5, flow: 40, pump: true, drain: false, ua_flow: 12, zero: 0 };
const ev = (expr: string, values: Record<string, number | boolean> = tags) =>
  evaluateExpression(expr, values);

test("evaluates literals", () => {
  assert.equal(ev("42"), 42);
  assert.equal(ev("3.14"), 3.14);
  assert.equal(ev(".5"), 0.5);
  assert.equal(ev("1e3"), 1000);
  assert.equal(ev("true"), true);
  assert.equal(ev("false"), false);
  assert.equal(ev('"High"'), "High");
  assert.equal(ev("'OK'"), "OK");
  assert.equal(ev('""'), "");
  assert.equal(ev('"say \\"hi\\""'), 'say "hi"');
  assert.equal(ev("'it\\'s'"), "it's");
});

test("resolves tag identifiers", () => {
  assert.equal(ev("level"), 72.5);
  assert.equal(ev("pump"), true);
  assert.equal(ev("ua_flow"), 12);
  assert.equal(ev("  level  "), 72.5);
});

test("applies unary operators", () => {
  assert.equal(ev("!pump"), false);
  assert.equal(ev("!!drain"), false);
  assert.equal(ev("-flow"), -40);
  assert.equal(ev("--flow"), 40);
  assert.equal(ev("-(2 + 3)"), -5);
  assert.equal(ev("!0"), true);
  assert.equal(ev('!""'), true);
});

test("applies arithmetic with standard precedence", () => {
  assert.equal(ev("2 + 3 * 4"), 14);
  assert.equal(ev("(2 + 3) * 4"), 20);
  assert.equal(ev("10 - 4 - 3"), 3);
  assert.equal(ev("24 / 4 / 2"), 3);
  assert.equal(ev("level * 2"), 145);
  assert.equal(ev("flow / 8 + ua_flow"), 17);
  assert.equal(ev("2 * -3"), -6);
  assert.equal(ev("pump + 1"), 2);
});

test("concatenates when either side of + is a string", () => {
  assert.equal(ev('"Level: " + level'), "Level: 72.5");
  assert.equal(ev('flow + " L/min"'), "40 L/min");
  assert.equal(ev('"a" + "b"'), "ab");
});

test("compares numbers and strings", () => {
  assert.equal(ev("level > 70"), true);
  assert.equal(ev("level >= 72.5"), true);
  assert.equal(ev("level < 72.5"), false);
  assert.equal(ev("level <= 72.5"), true);
  assert.equal(ev("flow == 40"), true);
  assert.equal(ev("flow != 40"), false);
  assert.equal(ev("pump == true"), true);
  assert.equal(ev("\"OK\" == 'OK'"), true);
  assert.equal(ev('"a" < "b"'), true);
  assert.equal(ev("1 + 1 == 2"), true);
});

test("equality is strict across types", () => {
  assert.equal(ev("pump == 1"), false);
  assert.equal(ev('"40" == flow'), false);
  assert.equal(ev('"40" != flow'), true);
});

test("applies logical operators with && binding tighter than ||", () => {
  assert.equal(ev("pump && drain"), false);
  assert.equal(ev("pump || drain"), true);
  assert.equal(ev("drain && pump || true"), true);
  assert.equal(ev("true || false && false"), true);
  assert.equal(ev("level > 50 && !drain"), true);
  assert.equal(ev("level > 80 || flow < 10"), false);
});

test("logical operators short-circuit", () => {
  assert.equal(ev("drain && 1 / zero"), false);
  assert.equal(ev("pump || missing"), true);
});

test("evaluates ternaries, right-associatively, and only the chosen branch", () => {
  assert.equal(ev('level > 90 ? "High" : "OK"'), "OK");
  assert.equal(ev("pump ? flow : 0"), 40);
  assert.equal(ev('level > 90 ? "High" : level > 70 ? "Warn" : "OK"'), "Warn");
  assert.equal(ev('drain ? 1 / zero : "safe"'), "safe");
  assert.equal(ev("(pump ? 2 : 3) * 10"), 20);
  assert.equal(ev("pump ? drain ? 1 : 2 : 3"), 2);
});

test("returns null on invalid syntax", () => {
  for (const expr of [
    "",
    "   ",
    "1 +",
    "(1 + 2",
    "1 + 2)",
    "1 2",
    "level >",
    "? 1 : 2",
    "pump ? 1",
    '"unterminated',
    "'x",
    "1 === 1",
    "a = 1",
    "level.toString()",
    "@",
    "#",
    "&&",
    "1 & 2",
    "1..2",
  ]) {
    assert.equal(ev(expr), null, expr);
  }
});

test("returns null on division by zero and type errors", () => {
  assert.equal(ev("1 / 0"), null);
  assert.equal(ev("level / zero"), null);
  assert.equal(ev("level / (flow - 40)"), null);
  assert.equal(ev('"a" * 2'), null);
  assert.equal(ev('-"a"'), null);
  assert.equal(ev('"a" > 1'), null);
  assert.equal(ev("1e308 * 10"), null);
});

test("returns null for unknown tags and never reaches the prototype chain", () => {
  assert.equal(ev("missing"), null);
  assert.equal(ev("constructor"), null);
  assert.equal(ev("toString"), null);
  assert.equal(ev("__proto__"), null);
  assert.equal(ev("level", {}), null);
});

test("never throws on hostile input", () => {
  assert.equal(ev("(".repeat(100_000) + "1" + ")".repeat(100_000)), null);
  assert.equal(ev("process.exit(1)"), null);
  assert.equal(ev("globalThis"), null);
});
