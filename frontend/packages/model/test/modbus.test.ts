import assert from "node:assert/strict";
import { test } from "vitest";
import { manualAddress, parseModbus } from "@uptimehmi/model/modbus.ts";
import { parseProject } from "@uptimehmi/model/project.ts";
import { defaultLayout } from "@uptimehmi/model/screens.ts";
import { defaultProgram } from "@uptimehmi/model/program.ts";
import { emptySource } from "@uptimehmi/model/opc.ts";

const level = {
  id: "mb_level",
  label: "Tank level",
  type: "number" as const,
  unit: "%",
  min: 0,
  max: 100,
  table: "holding" as const,
  address: 0,
  writable: false,
  node: "holding:0",
};

test("projects without Modbus stay unchanged and Modbus tags parse", () => {
  const project = parseProject({
    name: "Plant",
    layout: defaultLayout,
    program: defaultProgram,
    recipes: [],
    opc: emptySource,
  });
  assert.equal(project.modbus, undefined);
  const source = parseModbus({ host: "127.0.0.1", port: 5020, unit: 1, tags: [level] });
  assert.equal(source.tags[0].node, "holding:0");
  const withModbus = parseProject({
    ...project,
    modbus: parseModbus({ host: "127.0.0.1", port: 5020, unit: 1, tags: [level] }),
  });
  assert.equal(withModbus.modbus?.tags[0].id, "mb_level");
  assert.throws(
    () => parseModbus({ host: "127.0.0.1", port: 5020, tags: [{ ...level, id: "ua_level" }] }),
    /Invalid Modbus tag/,
  );
});

test("Modbus numbers keep how the device stores them", () => {
  const source = (tag: object) =>
    parseModbus({ host: "plc", port: 502, tags: [{ ...level, ...tag }] });
  const [tag] = source({ format: "float32", address: 7, scale: 0.1, decimals: 1 }).tags;
  assert.deepEqual([tag.format, tag.scale, tag.offset, tag.decimals], ["float32", 0.1, 0, 1]);
  const bit = { type: "boolean", table: "input", bit: 3 };
  assert.equal(source(bit).tags[0].node, "input:0.3");
  for (const [change, reason] of [
    [{ table: "input", writable: true }, /only holding registers and coils/],
    [{ address: 65535, format: "int32" }, /two registers/],
    [{ address: 65536 }, /0 to 65535/],
    [{ scale: 0 }, /scale/],
    [{ format: "text" }, /number format/],
    [{ ...bit, bit: 16 }, /bit must be/],
    [{ ...bit, table: "holding", writable: true }, /only be read/],
  ] as const)
    assert.throws(() => source(change), reason);
  for (const host of ["", "a b", "http://plc", "plc/x"])
    assert.throws(() => parseModbus({ host, port: 502, tags: [] }), /device address/);
});

const drive = { id: "drive", name: "Drive", host: "10.0.0.6", port: 502, unit: 2 };

test("a project saved with one device keeps it, and several get names", () => {
  const old = parseModbus({ host: "10.0.0.5", port: 502, unit: 3, tags: [level] });
  assert.deepEqual(old.devices, [
    {
      id: "device1",
      name: "Modbus device",
      host: "10.0.0.5",
      port: 502,
      unit: 3,
      wordOrder: "high",
    },
  ]);
  assert.equal(old.tags[0].device, "device1");
  assert.deepEqual(parseModbus(old), old);

  const both = parseModbus({
    devices: [...old.devices, drive],
    tags: [...old.tags, { ...level, id: "mb_speed", device: "drive" }],
  });
  assert.deepEqual(
    both.tags.map((tag) => tag.device),
    ["device1", "drive"],
  );
  for (const [devices, tags, reason] of [
    [[drive, { ...drive, id: "other", name: "DRIVE" }], [], /its own name/],
    [[drive, { ...drive, name: "Other" }], [], /its own name/],
    [[{ ...drive, name: " " }], [], /a name of up to 48/],
    [[{ ...drive, id: "A b" }], [], /Invalid Modbus device/],
    [[drive], [{ ...level, device: "gone" }], /Tank level: choose the Modbus device/],
    [Array.from({ length: 33 }, () => drive), [], /up to 32 Modbus devices/],
  ] as const)
    assert.throws(() => parseModbus({ devices, tags }), reason);
});

test("Modbus addresses are also shown the way manuals print them", () => {
  assert.equal(manualAddress("holding", 0), "40001");
  assert.equal(manualAddress("input", 107), "30108");
  assert.equal(manualAddress("coil", 9), "00010");
  assert.equal(manualAddress("discrete", 9998), "19999");
  assert.equal(manualAddress("holding", 9999), "410000");
});
