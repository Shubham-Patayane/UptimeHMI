import assert from "node:assert/strict";
import { test } from "vitest";
import { changeSource } from "../src/features/opc/opcProject.ts";
import {
  bindByPrefix,
  bindComponent,
  createInstance,
  makeComponent,
  pageTags,
  removeComponent,
  syncBindings,
  tagPrefix,
} from "@uptimehmi/screens/layout/components.ts";
import { createWidget } from "@uptimehmi/screens/layout/createWidget.ts";
import {
  anchorBox,
  anchorTemplate,
  templateFromPreset,
} from "@uptimehmi/screens/layout/templates.ts";
import { demoEndpoint, emptySource, type Mapping } from "@uptimehmi/model/opc.ts";
import {
  baseLayer,
  blankPage,
  defaultLayout,
  defaultStyle,
  parseLayout,
  type Component,
  type Layout,
  type Page,
  type Template,
  type Widget,
} from "@uptimehmi/model/screens.ts";
import { applyFeed, type Feed } from "@uptimehmi/model/protocol.ts";
import { tags } from "@uptimehmi/model/tags.ts";

const pump = tags.find((t) => t.id === "pump")!;
const speed = tags.find((t) => t.id === "speed")!;
const mapping = (base: typeof pump, id: string, writable: boolean): Mapping => ({
  ...base,
  id,
  node: `ns=1;s=${id}`,
  writable,
});
const m1 = [
  mapping(pump, "ua_m1_running", false),
  mapping(pump, "ua_m1_cmd", true),
  mapping(speed, "ua_m1_speed", true),
];
const m2 = [
  mapping(pump, "ua_m2_running", false),
  mapping(pump, "ua_m2_cmd", true),
  mapping(speed, "ua_m2_speed", true),
];
const catalog = [...tags, ...m1, ...m2];
const page = blankPage("skid", "Skid");
const place = (
  kind: "indicator" | "toggle" | "setpoint",
  tag: string,
  x: number,
  y: number,
): Widget => ({
  ...createWidget(kind, emptySource, page, "base"),
  id: `${kind}-${tag}`,
  tag,
  x,
  y,
  w: 120,
  h: 80,
});
const selection = [
  place("indicator", "ua_m1_running", 100, 100),
  place("toggle", "ua_m1_cmd", 220, 100),
  place("setpoint", "ua_m1_speed", 100, 180),
];

test("make component turns tags into parameters named without their shared prefix", () => {
  assert.equal(tagPrefix(["ua_m1_running", "ua_m1_cmd"]), "ua_m1_");
  assert.equal(tagPrefix(["pump-a1", "pump-b2"]), "pump-");
  assert.equal(tagPrefix(["level", "flow"]), "");
  const { component, instance } = makeComponent(selection, catalog, [], {
    component: "motor",
    instance: "m1",
  });
  assert.deepEqual(component.params, [
    { id: "running", name: "Feed pump", type: "boolean", writable: false },
    { id: "cmd", name: "Feed pump", type: "boolean", writable: true },
    { id: "speed", name: "Pump speed", type: "number", writable: true },
  ]);
  assert.deepEqual([component.width, component.height], [240, 160]);
  assert.deepEqual(
    component.widgets.map((w) => [w.tag, w.x, w.y, w.layer]),
    [
      ["$running", 0, 0, "base"],
      ["$cmd", 120, 0, "base"],
      ["$speed", 0, 80, "base"],
    ],
  );
  assert.deepEqual(instance, {
    id: "m1",
    kind: "component",
    label: "Component",
    tag: "",
    layer: "base",
    x: 100,
    y: 100,
    w: 240,
    h: 160,
    style: defaultStyle,
    component: "motor",
    bindings: { running: "ua_m1_running", cmd: "ua_m1_cmd", speed: "ua_m1_speed" },
  });
  const layout: Layout = {
    pages: [{ ...page, widgets: [instance] }],
    components: [component],
    template: null,
  };
  assert.deepEqual(parseLayout(layout, catalog), layout);
  assert.equal(
    makeComponent(selection, catalog, [component], { component: "c2", instance: "i2" }).component
      .name,
    "Component 2",
  );
  assert.throws(() => makeComponent([], catalog, [], { component: "x", instance: "y" }), /Select/);
});

test("instances substitute their bound tags for parameters and rebind by prefix", () => {
  const { component } = makeComponent(selection, catalog, [], {
    component: "motor",
    instance: "m1",
  });
  const withLayer = { ...component, layers: [{ ...baseLayer, tag: "$running" }] };
  const bound = bindComponent(withLayer, { running: "ua_m2_running", cmd: "ua_m2_cmd" });
  assert.deepEqual(
    bound.widgets.map((w) => w.tag),
    ["ua_m2_running", "ua_m2_cmd", ""],
  );
  assert.equal(bound.layers[0].tag, "ua_m2_running");
  assert.equal(component.widgets[0].tag, "$running");
  const rebound = bindByPrefix(component.params, catalog, "ua_m2_", {
    running: "ua_m1_running",
    cmd: "",
    speed: "x",
  });
  assert.deepEqual(rebound, { running: "ua_m2_running", cmd: "ua_m2_cmd", speed: "ua_m2_speed" });
  assert.deepEqual(bindByPrefix(component.params, catalog, "none_", { running: "pump" }), {
    running: "pump",
    cmd: "",
    speed: "",
  });
  const fresh = createInstance(component, catalog, page, "base", "m9");
  assert.equal(fresh.bindings.cmd, "pump");
  assert.equal(fresh.bindings.speed, "target");
});

test("editing parameters keeps instance bindings in step; removing a component removes its instances", () => {
  const { component, instance } = makeComponent(selection, catalog, [], {
    component: "motor",
    instance: "m1",
  });
  const layout: Layout = {
    pages: [{ ...page, widgets: [instance] }],
    components: [component],
    template: null,
  };
  const renamed: Component = {
    ...component,
    params: [component.params[0], { ...component.params[2], id: "rate" }],
  };
  const synced = syncBindings(layout, renamed);
  const [widget] = synced.pages[0].widgets;
  assert.deepEqual(widget.kind === "component" && widget.bindings, {
    running: "ua_m1_running",
    rate: "",
  });
  assert.deepEqual(removeComponent(layout, "motor"), { ...layout, pages: [page], components: [] });
});

test("template widgets anchor to the nearest edge of a larger page or stretch across its middle", () => {
  const from = { width: 1000, height: 800 };
  const to = { width: 1400, height: 1000 };
  assert.deepEqual(anchorBox({ x: 0, y: 0, w: 1000, h: 60 }, from, to), {
    x: 0,
    y: 0,
    w: 1400,
    h: 60,
  });
  assert.deepEqual(anchorBox({ x: 880, y: 10, w: 100, h: 40 }, from, to), {
    x: 1280,
    y: 10,
    w: 100,
    h: 40,
  });
  assert.deepEqual(anchorBox({ x: 20, y: 740, w: 960, h: 40 }, from, to), {
    x: 20,
    y: 940,
    w: 1360,
    h: 40,
  });
  assert.deepEqual(anchorBox({ x: 20, y: 100, w: 100, h: 100 }, from, to), {
    x: 20,
    y: 100,
    w: 100,
    h: 100,
  });
  assert.deepEqual(anchorBox({ x: 880, y: 740, w: 100, h: 40 }, from, from), {
    x: 880,
    y: 740,
    w: 100,
    h: 40,
  });
});

test("the header preset becomes a valid shared template sized to the smallest page", () => {
  const pages = [
    ...defaultLayout.pages,
    { ...blankPage("small", "Small"), width: 1024, height: 700 },
  ];
  const template = templateFromPreset(pages, "Water plant");
  assert.deepEqual([template.width, template.height], [1024, 700]);
  assert.ok(template.widgets.some((w) => w.kind === "label" && w.label === "Water plant"));
  const navs = template.widgets.filter((w) => w.kind === "nav");
  assert.ok(
    navs.length > 0 && navs.every((w) => w.kind === "nav" && pages.some((p) => p.id === w.target)),
  );
  const layout = { ...defaultLayout, pages, template };
  assert.deepEqual(parseLayout(layout), layout);
  const anchored = anchorTemplate(template, defaultLayout.pages[0]);
  assert.equal(anchored.find((w) => w.kind === "rect")?.w, defaultLayout.pages[0].width);
  assert.ok(
    anchored.every(
      (w) =>
        w.x + w.w <= defaultLayout.pages[0].width && w.y + w.h <= defaultLayout.pages[0].height,
    ),
  );
});

test("removing, retyping or write-blocking a bound tag is refused", () => {
  const source = { endpoint: demoEndpoint, tags: m1 };
  const { component, instance } = makeComponent(selection, catalog, [], {
    component: "motor",
    instance: "m1",
  });
  const layout: Layout = {
    pages: [{ ...page, widgets: [instance] }],
    components: [component],
    template: null,
  };
  assert.throws(
    () => changeSource(layout, source, { ...source, tags: [m1[1], m1[2]] }),
    /is used on Skid/,
  );
  assert.throws(
    () =>
      changeSource(layout, source, {
        ...source,
        tags: [{ ...m1[0], type: "number", max: 100 }, m1[1], m1[2]],
      }),
    /is used on Skid/,
  );
  assert.throws(
    () =>
      changeSource(layout, source, {
        ...source,
        tags: [m1[0], { ...m1[1], writable: false }, m1[2]],
      }),
    /drives controls on Skid/,
  );
});

test("a page declares the tags it shows, including its template, embeds, pop-ups, components and expressions", () => {
  const { component, instance } = makeComponent(selection, catalog, [], {
    component: "motor",
    instance: "m1",
  });
  const extra = (id: string, kind: string, fields: object) =>
    ({ ...place("indicator", "level", 0, 0), id, kind, ...fields }) as Widget;
  const detail = { ...blankPage("detail", "Detail"), widgets: [place("indicator", "flow", 0, 0)] };
  const popup = {
    ...blankPage("popup", "Popup"),
    layers: [{ ...baseLayer, tag: "drain" }],
    widgets: [],
  };
  const elsewhere = {
    ...blankPage("other", "Other"),
    widgets: [place("indicator", "temperature", 0, 0)],
  };
  const main: Page = {
    ...page,
    useTemplate: true,
    widgets: [
      instance,
      {
        ...place("indicator", "speed", 0, 0),
        style: { ...defaultStyle, expression: "pressure * 2 + level" },
      },
      extra("embed", "embed", { tag: "", target: "detail" }),
      extra("pop", "button", { tag: "", action: "dialog", target: "popup", writeValue: 0 }),
      extra("go", "nav", { tag: "", mode: "page", target: "other" }),
      extra("loop", "embed", { tag: "", target: page.id }),
    ],
  };
  const template: Template = {
    width: 1280,
    height: 800,
    layers: [{ ...baseLayer }],
    widgets: [place("indicator", "target", 0, 0)],
  };
  const layout: Layout = {
    pages: [main, detail, popup, elsewhere],
    components: [component],
    template,
  };
  assert.deepEqual(pageTags(layout, main), [
    "drain",
    "flow",
    "level",
    "pressure",
    "speed",
    "target",
    "ua_m1_cmd",
    "ua_m1_running",
    "ua_m1_speed",
  ]);
  assert.deepEqual(pageTags(layout, { ...main, useTemplate: false })?.includes("target"), false);
  assert.deepEqual(pageTags(layout, { ...elsewhere, useTemplate: false }), ["temperature"]);
  const plugin = extra("plug", "custom", { plugin: "gauge", props: {} });
  const withPlugin = {
    ...layout,
    pages: layout.pages.map((item) =>
      item.id === detail.id ? { ...detail, widgets: [plugin] } : item,
    ),
  };
  assert.deepEqual(pageTags(withPlugin, main), [
    "drain",
    "level",
    "pressure",
    "speed",
    "target",
    "ua_m1_cmd",
    "ua_m1_running",
    "ua_m1_speed",
  ]);
  assert.deepEqual(
    pageTags(withPlugin, main, () => ["flow", "pressure"]),
    [
      "drain",
      "flow",
      "level",
      "pressure",
      "speed",
      "target",
      "ua_m1_cmd",
      "ua_m1_running",
      "ua_m1_speed",
    ],
  );
});

test("a scoped feed replaces values on a full frame and merges a delta, null removing a value", () => {
  const base = {
    at: 1,
    clients: 1,
    run: { status: "idle", message: "", step: -1 },
    opc: { state: "off", message: "", lastRead: null, faults: {} },
  } as unknown as Omit<Feed, "values">;
  const full = applyFeed(undefined, { ...base, values: { level: 60, pump: true } });
  assert.deepEqual(full.values, { level: 60, pump: true });
  const merged = applyFeed(full, {
    ...base,
    at: 2,
    values: { level: 61, pump: null },
    delta: true,
  });
  assert.deepEqual(merged, { ...base, at: 2, values: { level: 61 } });
  assert.deepEqual(full.values, { level: 60, pump: true });
  assert.deepEqual(applyFeed(merged, { ...base, values: { flow: 5 } }).values, { flow: 5 });
  assert.deepEqual(applyFeed(undefined, { ...base, values: { flow: 5 }, delta: true }).values, {
    flow: 5,
  });
});
