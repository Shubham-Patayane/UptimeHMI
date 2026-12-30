import assert from "node:assert/strict";
import { test } from "vitest";
import { emptySource, type Mapping } from "@uptimehmi/model/opc.ts";
import { defaultProgram } from "@uptimehmi/model/program.ts";
import { parseProject } from "@uptimehmi/model/project.ts";
import type { Preset } from "@uptimehmi/model/protocol.ts";
import { defaultLayout } from "@uptimehmi/model/screens.ts";

// backend/tests/test_plc_write.py checks the same presets against backend/uptime_hmi/project.py.
const setpoint: Mapping = {
  id: "ua_setpoint",
  node: "ns=1;s=TempSetpoint",
  type: "number",
  label: "Setpoint",
  unit: "°C",
  min: 0,
  max: 100,
  writable: true,
};
const command: Mapping = {
  ...setpoint,
  id: "ua_command",
  node: "ns=1;s=Enable",
  type: "boolean",
  label: "Heat pump enable",
  unit: "",
  min: 0,
  max: 1,
};
const tank: Mapping = {
  ...setpoint,
  id: "ua_tank",
  node: "ns=1;s=Tank",
  label: "Tank",
  writable: false,
};
const base = {
  name: "Plant",
  layout: defaultLayout,
  program: defaultProgram,
  recipes: [],
  opc: { ...emptySource, tags: [setpoint, command, tank] },
};
const presetsOf = (presets: unknown[], project = base) =>
  parseProject({ ...project, recipes: presets as Preset[] }).recipes;

test("simulator presets parse unchanged and PLC values are optional", () => {
  const legacy = [{ name: "Normal", target: 68, speed: 70 }];
  assert.deepEqual(presetsOf(legacy), legacy);
  assert.deepEqual(presetsOf([{ ...legacy[0], values: {} }]), legacy);
  const plc = { name: "Eco", values: { ua_setpoint: 45, ua_command: false } };
  const both = { name: "Both", target: 40, speed: 30, values: { ua_setpoint: 60.5 } };
  assert.deepEqual(presetsOf([plc, both]), [plc, both]);
});

test("presets reject values the write path would refuse", () => {
  for (const [preset, message] of [
    [{ name: "Empty" }, /^Error: Preset Empty needs simulator settings or PLC values$/],
    [{ name: "Empty", values: {} }, /needs simulator settings or PLC values/],
    [{ name: "Half", target: 40 }, /Pump speed/],
    [{ name: "Bad", values: null }, /^Error: Preset Bad: PLC values must be an object$/],
    [{ name: "Bad", values: [] }, /must be an object/],
    [
      { name: "Bad", values: { ua_tank: 3 } },
      /^Error: Preset Bad: ua_tank is not a writable PLC tag$/,
    ],
    [{ name: "Bad", values: { speed: 30 } }, /speed is not a writable PLC tag/],
    [
      { name: "Bad", values: { ua_setpoint: 101 } },
      /^Error: Preset Bad: Setpoint must be between 0 and 100$/,
    ],
    [
      { name: "Bad", values: { ua_setpoint: true } },
      /^Error: Preset Bad: expected number for Setpoint$/,
    ],
    [{ name: "Bad", values: { ua_setpoint: Number.NaN } }, /expected number/],
    [{ name: "Bad", values: { ua_command: 1 } }, /expected boolean for Heat pump enable/],
  ] as const)
    assert.throws(() => presetsOf([preset]), message);
  const readOnly = {
    ...base,
    opc: { ...base.opc, tags: [{ ...setpoint, writable: false }, command] },
  };
  assert.throws(
    () => presetsOf([{ name: "Eco", values: { ua_setpoint: 45 } }], readOnly),
    /not a writable/,
  );
});
