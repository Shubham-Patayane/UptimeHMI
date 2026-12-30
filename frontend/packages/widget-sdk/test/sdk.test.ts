import { afterEach, expect, test, vi } from "vitest";
import type { Tag } from "@uptimehmi/model/tags.ts";
import {
  defineWidget,
  field,
  findWidget,
  provideWidgets,
  readProps,
  readSlots,
  readyWidgets,
} from "../src/index.ts";

const make = (id: string) =>
  defineWidget({
    id,
    title: id,
    description: "",
    size: [160, 80],
    fields: { note: field.text({ title: "Note", fallback: "-" }) },
    Face: () => null,
  });

afterEach(() => vi.restoreAllMocks());

test("ids that saved pages or the server could not use are refused", () => {
  expect(() => make("Acme Mixer")).toThrow(/lower case/);
  expect(() => make("tank")).toThrow(/built-in/);
  expect(() => make("custom")).toThrow(/built-in/);
});

test("saved settings are read safely", () => {
  const fields = {
    size: field.number({ title: "Size", fallback: 5, min: 0, max: 10 }),
    tone: field.choice({ title: "Tone", choices: ["ok", "bad"], fallback: "ok" }),
    on: field.flag({ title: "On", fallback: true }),
  };
  expect(readProps(fields, { size: 99, tone: "pink", on: "yes" })).toEqual({
    size: 10,
    tone: "ok",
    on: true,
  });
  expect(readProps(fields, { size: "7" }).size).toBe(7);
  expect(readProps(fields, { size: "" }).size).toBe(5);
});

test("a broken pack is skipped and the rest still load", async () => {
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  await provideWidgets({
    good: async () => ({ default: make("acme-good") }),
    pair: async () => ({ default: [make("acme-one"), make("acme-two")] }),
    throws: async () => {
      throw new Error("boom");
    },
    wrong: async () => ({ default: 42 }),
  });
  expect((await readyWidgets()).map((w) => w.id)).toEqual(["acme-good", "acme-one", "acme-two"]);
  expect(findWidget("acme-one")?.title).toBe("acme-one");
  expect(log).toHaveBeenCalledTimes(2);
});

const tag = (id: string, type: Tag["type"], writable: boolean) =>
  ({ id, label: id, unit: "", type, writable, min: 0, max: 100 }) as Tag;

test("a slot gives only a usable reading, and a write only for a writable tag", async () => {
  const slots = {
    flow: { title: "Flow", bind: "number" },
    pump: { title: "Pump", bind: "writable" },
    empty: { title: "Empty", bind: "any" },
    wrong: { title: "Wrong", bind: "boolean" },
  } as const;
  const catalog = [tag("flow1", "number", false), tag("pump1", "boolean", true)];
  const binds = {
    flow: { from: "tag", tag: "flow1" },
    pump: { from: "tag", tag: "pump1" },
    wrong: { from: "tag", tag: "flow1" },
  } as const;
  const write = vi.fn(async () => {});
  const read = readSlots(slots, binds, catalog, { flow1: 12.5, pump1: false }, write);
  expect(read.flow).toMatchObject({ value: 12.5, tag: { id: "flow1" } });
  expect(read.flow.write).toBeUndefined();
  expect(read.empty).toEqual({});
  expect(read.wrong).toEqual({});
  await read.pump.write?.(true);
  expect(write).toHaveBeenCalledWith("pump1", true);

  expect(readSlots(slots, binds, catalog, {}, write).flow.value).toBeUndefined();
  expect(readSlots(slots, binds, catalog, {}).pump.write).toBeUndefined();
});

test("slot names the server would refuse are refused here", () => {
  const withSlots = (names: string[]) => () =>
    defineWidget({
      ...make("acme-slots"),
      slots: Object.fromEntries(names.map((name) => [name, { title: name, bind: "any" }])),
    });
  expect(withSlots(["inFlow", "outFlow"])).not.toThrow();
  expect(withSlots(["in_flow"])).toThrow(/letters and digits/);
  expect(withSlots(["label"])).toThrow(/not "label"/);
  expect(withSlots(["note"])).toThrow(/both a slot and a field/);
  expect(withSlots(Array.from({ length: 9 }, (_, i) => `s${i}`))).toThrow(/up to 8/);
  expect(() => defineWidget({ ...make("acme-cat"), category: "All" })).toThrow(/reserved/);
});
