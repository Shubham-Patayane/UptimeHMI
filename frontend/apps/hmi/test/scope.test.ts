import assert from "node:assert/strict";
import { test } from "vitest";
import { viewTags } from "../src/scope.ts";
import { parseProject } from "@uptimehmi/model/project.ts";
import { defaultLayout, defaultStyle } from "@uptimehmi/model/screens.ts";
import { defaultProgram } from "@uptimehmi/model/program.ts";
import { tags } from "@uptimehmi/model/tags.ts";
import { emptySource } from "@uptimehmi/model/opc.ts";
import type { ModbusTag } from "@uptimehmi/model/modbus.ts";

const demoTag: Omit<ModbusTag, "id" | "writable"> = {
  label: "Speed",
  node: "",
  type: "number",
  device: "drive",
  table: "holding",
  address: 1,
  format: "uint16",
  unit: "%",
  min: 0,
  max: 100,
};

const project = parseProject({
  name: "Scope",
  layout: defaultLayout,
  program: defaultProgram,
  recipes: [{ name: "Eco", target: 60, speed: 50 }],
  opc: emptySource,
});

test("each view declares the tags it shows, and audit declares none", () => {
  assert.deepEqual(viewTags("audit", project, ""), []);
  assert.ok(viewTags("trends", project, "")?.includes("level"));
  assert.ok(viewTags("alarms", project, "")?.includes("level"));
  assert.deepEqual(viewTags("sequences", project, "")?.includes("speed"), true);
  const page = defaultLayout.pages[0];
  assert.deepEqual(viewTags("screens", project, page.id), viewTags("overview", project, ""));
});

test("an editor gets live values for every tag it offers, also those not used yet", () => {
  const tag = { ...tags[0], id: "ua_new", node: "ns=1;s=New", writable: true };
  const wired = { ...project, opc: { ...emptySource, tags: [tag] } };
  for (const view of ["sequences", "logic"] as const)
    for (const { id } of [...tags, tag]) assert.ok(viewTags(view, wired, "")?.includes(id), id);
  assert.ok(viewTags("recipes", wired, "")?.includes("ua_new"));
});

test("Modbus tags are live on the PLC connection and preset pages too", () => {
  const tag = { ...demoTag, id: "mb_speed", writable: true };
  const wired = parseProject({
    ...project,
    modbus: {
      devices: [
        { id: "drive", name: "Drive", host: "192.0.2.5", port: 502, unit: 1, wordOrder: "high" },
      ],
      tags: [tag],
    },
  });
  for (const view of ["opc", "tags", "recipes"] as const)
    assert.ok(viewTags(view, wired, "")?.includes("mb_speed"), view);
});

test("a custom widget without declared tags stays scoped to inferred tags", () => {
  const plugin = {
    id: "plug",
    kind: "custom" as const,
    label: "Plugin",
    tag: "level",
    plugin: "gauge",
    props: { other: "flow" },
    layer: defaultLayout.pages[0].layers[0].id,
    x: 20,
    y: 20,
    w: 120,
    h: 80,
    style: defaultStyle,
  };
  const layout = { ...defaultLayout, pages: [{ ...defaultLayout.pages[0], widgets: [plugin] }] };
  const withPlugin = { ...project, layout };
  assert.deepEqual(viewTags("screens", withPlugin, layout.pages[0].id), ["flow", "level"]);
  assert.deepEqual(
    viewTags("screens", withPlugin, layout.pages[0].id, () => ["flow"]),
    ["flow", "level"],
  );
});

test("the designer gets live values for components and the template, also when no page shows them", () => {
  const widget = (id: string, tag: string) => ({
    ...defaultLayout.pages[0].widgets[0],
    id,
    kind: "reading" as const,
    label: id,
    tag,
    style: defaultStyle,
  });
  const base = { width: 200, height: 200, layers: defaultLayout.pages[0].layers };
  const layout = {
    ...defaultLayout,
    pages: [{ ...defaultLayout.pages[0], widgets: [] }],
    components: [
      { ...base, id: "c1", name: "Part", params: [], widgets: [widget("a", "ua_part")] },
    ],
    template: { ...base, widgets: [widget("b", "ua_header")] },
  } as typeof defaultLayout;
  const seen = viewTags("designer", { ...project, layout }, "");
  assert.ok(seen?.includes("ua_part"));
  assert.ok(seen?.includes("ua_header"));
  assert.ok(!viewTags("screens", { ...project, layout }, "")?.includes("ua_part"));
});
