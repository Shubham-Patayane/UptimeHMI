import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "vitest";
import { evaluateExpression, parseExpression } from "@uptimehmi/model/expressions.ts";
import { emptySource } from "@uptimehmi/model/opc.ts";
import { defaultProgram } from "@uptimehmi/model/program.ts";
import { parseProject } from "@uptimehmi/model/project.ts";
import { defaultLayout } from "@uptimehmi/model/screens.ts";
import { tags } from "@uptimehmi/model/tags.ts";
import {
  evaluateVirtual,
  isVirtual,
  parseScripts,
  parseVirtualTags,
  roundTo,
  virtualLimits,
  virtualSignals,
  type Action,
  type EventScript,
  type VirtualTag,
} from "@uptimehmi/model/virtual.ts";

// The station evaluates and validates with backend/uptime_hmi twins; both read these files.
const read = (name: string) => JSON.parse(readFileSync(new URL(name, import.meta.url), "utf8"));
const expressions = read("../../../../contracts/vectors/expression-vectors.json") as {
  values: Record<string, number | boolean>;
  cases: [string, unknown][];
};
const shared = read("../../../../contracts/vectors/virtual-vectors.json");

const calc = (id: string, expression: string, extra: Partial<VirtualTag> = {}): VirtualTag => ({
  id,
  label: id,
  unit: "",
  type: "number",
  min: 0,
  max: 100,
  expression,
  ...extra,
});
const log: Action = { kind: "log", message: "x" };
const script = (actions: Action[], extra: Partial<EventScript> = {}): EventScript => ({
  id: "s1",
  name: "Rinse",
  enabled: true,
  trigger: { kind: "interval", seconds: 1 },
  condition: "",
  actions,
  ...extra,
});
const nest = (depth: number): Action => ({
  kind: "if",
  expression: "pump",
  do: depth > 1 ? [nest(depth - 1)] : [log],
  else: [],
});

test("expressions match the shared vectors value for value", () => {
  for (const [expr, expected] of expressions.cases) {
    assert.equal(evaluateExpression(expr, expressions.values), expected, expr);
  }
});

test("parsed expressions list the tags they read, including braced references", () => {
  assert.deepEqual(parseExpression("level + {ua_1-2} * level > flow").refs, [
    "level",
    "ua_1-2",
    "flow",
  ]);
  assert.throws(() => parseExpression("1 +"), /Unexpected end of expression/);
});

test("virtual tags and scripts parse exactly as the station parses them", () => {
  const parsed = parseVirtualTags(shared.virtualTags, tags);
  assert.deepEqual(parsed, shared.parsedTags);
  assert.deepEqual(evaluateVirtual(parsed, shared.values), shared.evaluated);
  assert.deepEqual(
    parseScripts(shared.scripts, [...tags, ...virtualSignals(parsed)]),
    shared.parsedScripts,
  );
  for (const [input, message] of shared.invalidTags)
    assert.throws(() => parseVirtualTags(input, tags), { message });
  for (const [input, message] of shared.invalidScripts)
    assert.throws(() => parseScripts([input], tags), { message });
});

test("legacy projects receive empty virtual tags and scripts; catalog entries are read-only", () => {
  const legacy = {
    name: "Legacy",
    layout: defaultLayout,
    program: defaultProgram,
    recipes: [],
    opc: emptySource,
  };
  const project = parseProject(legacy);
  assert.deepEqual([project.virtualTags, project.scripts], [[], []]);
  const withCalc = parseProject({ ...project, virtualTags: [calc("calc_room", "100 - level")] });
  assert.deepEqual(virtualSignals(withCalc.virtualTags), [
    {
      id: "calc_room",
      label: "calc_room",
      unit: "",
      type: "number",
      min: 0,
      max: 100,
      writable: false,
    },
  ]);
  assert.ok(isVirtual({ id: "calc_room" }) && !isVirtual({ id: "level" }));
  const alarm = {
    id: "room",
    label: "Room",
    tag: "calc_room",
    enabled: true,
    severity: "warning" as const,
    kind: "low" as const,
    threshold: 10,
    hysteresis: 0,
  };
  assert.deepEqual(parseProject({ ...withCalc, alarms: [alarm] }).alarms, [alarm]);
  assert.throws(
    () => parseProject({ ...withCalc, virtualTags: [calc("calc_x", "calc_x")] }),
    /cycle/,
  );
});

test("cycles are rejected and chains evaluate in dependency order", () => {
  assert.throws(
    () => parseVirtualTags([calc("calc_self", "calc_self + 1")], tags),
    /cycle: calc_self → calc_self/,
  );
  const chain = parseVirtualTags(
    [calc("calc_c", "calc_b + 1"), calc("calc_b", "calc_a + 1"), calc("calc_a", "1")],
    tags,
  );
  assert.deepEqual(evaluateVirtual(chain, {}), { calc_a: 1, calc_b: 2, calc_c: 3 });
  assert.throws(
    () =>
      parseVirtualTags(
        Array.from({ length: virtualLimits.tags + 1 }, (_, i) => calc(`calc_${i}`, "1")),
        tags,
      ),
    /up to 64/,
  );
});

test("unavailable inputs propagate and never become zero", () => {
  const list = parseVirtualTags(
    [
      calc("calc_ratio", "level / flow", { decimals: 2 }),
      calc("calc_twice", "calc_ratio * 2"),
      { ...calc("calc_high", "level > 50"), type: "boolean" },
      calc("calc_wrong", "level > 50"),
      calc("calc_text", '"a" + level'),
    ],
    tags,
  );
  assert.deepEqual(evaluateVirtual(list, { level: 50, flow: 3 }), {
    calc_ratio: 16.67,
    calc_twice: 33.34,
    calc_high: false,
  });
  assert.deepEqual(evaluateVirtual(list, { level: 50, flow: 0 }), { calc_high: false });
  assert.deepEqual(evaluateVirtual(list, { level: NaN, flow: 1 }), {});
  assert.equal(evaluateVirtual(list, { level: 50, flow: 3, calc_ratio: 99 }).calc_twice, 33.34);
  assert.equal(roundTo(2.345, 2), 2.35);
  assert.equal(roundTo(-2.5, 0), -2);
});

test("scripts enforce triggers, write targets, depth and size limits", () => {
  assert.ok(parseScripts([script([nest(virtualLimits.depth)])], tags));
  const signals = [...tags, ...virtualSignals(parseVirtualTags([calc("calc_x", "1")], tags))];
  const write: Action = { kind: "write", tag: "speed", expression: "speed + 1" };
  for (const [invalid, message] of [
    [script([nest(virtualLimits.depth + 1)]), /nest conditions/],
    [script(Array(virtualLimits.actions + 1).fill(log)), /up to 16 actions/],
    [script(Array(6).fill(nest(2))), /up to 16 actions/],
    [script([{ ...write, tag: "calc_x" }]), /writable tag/],
    [script([{ ...write, expression: "nope" }]), /unknown tag nope/],
    [script([{ kind: "delay", ms: 0 }]), /delay/],
    [script([log], { trigger: { kind: "interval", seconds: 86_401 } }), /repeat every/],
    [script([log], { trigger: { kind: "schedule", time: "24:00" } }), /HH:MM/],
    [script([log], { trigger: { kind: "change", tag: "missing" } }), /watch/],
    [script([log], { trigger: { kind: "cron" } as never }), /unknown trigger/],
    [script([{ kind: "exec" } as never]), /unknown action/],
  ] as const)
    assert.throws(() => parseScripts([invalid], signals), message);
  assert.throws(
    () => parseScripts([script([log]), script([log], { id: "s2", name: "rinse" })], tags),
    /unique/,
  );
  assert.throws(
    () =>
      parseScripts(
        Array.from({ length: virtualLimits.scripts + 1 }, (_, i) =>
          script([log], { id: `s${i}`, name: `S${i}` }),
        ),
        tags,
      ),
    /up to 32/,
  );
});
