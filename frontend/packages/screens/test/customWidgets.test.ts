import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "vitest";
import {
  cameraSrc,
  isSdkManifest,
  newSvgBinding,
  pluginBindableKeys,
  pluginFields,
  pluginSize,
  pluginState,
  svgOutput,
  withPluginDefaults,
  writeRequest,
} from "@uptimehmi/screens/plugins/customWidgets.ts";
import { createPluginWidget } from "@uptimehmi/screens/layout/createWidget.ts";
import { emptySource } from "@uptimehmi/model/opc.ts";
import {
  acceptsTag,
  blankPage,
  defaultLayout,
  defaultStyle,
  isPluginWidget,
  limits,
  parseLayout,
  type SvgBinding,
} from "@uptimehmi/model/screens.ts";
import { sanitizeSvg, svgIds } from "@uptimehmi/model/svg.ts";
import { tags } from "@uptimehmi/model/tags.ts";

const page = defaultLayout.pages[0];
const layout = (...widgets: unknown[]) => ({
  pages: [{ ...page, widgets }],
  components: [],
  template: null,
});
const box = { layer: "process", x: 20, y: 20, w: 320, h: 240, style: defaultStyle };
const drawing = '<svg viewBox="0 0 10 10"><rect id="lamp" width="10" height="10"/></svg>';
const binding: SvgBinding = {
  selector: "#lamp",
  prop: "fill",
  tag: "pump",
  onColor: "#00ff00",
  offColor: "#000000",
  min: 0,
  max: 1,
};
const svg = {
  ...box,
  id: "svg1",
  kind: "svg",
  label: "Drawing",
  tag: "",
  markup: drawing,
  fit: "contain",
  bindings: [binding],
};
const radial = { ...box, id: "rad1", kind: "radial", label: "Flow", tag: "flow" };
const camera = {
  ...box,
  id: "cam1",
  kind: "camera",
  label: "Camera",
  tag: "",
  url: "http://10.0.0.9/mjpeg",
  fit: "cover",
  refreshMs: 0,
};
const custom = {
  ...box,
  id: "cus1",
  kind: "custom",
  label: "Plugin",
  tag: "level",
  plugin: "tank-3d",
  props: { color: "#fff", rings: 3, glow: true },
};
const parsed = (widget: unknown) => parseLayout(layout(widget)).pages[0].widgets[0];
const rejects = (widget: unknown) => assert.throws(() => parseLayout(layout(widget)), Error);

// The same hostile sample and expected output are asserted in backend/tests/test_custom_widgets.py.
const hostile =
  '<?xml version="1.0"?><!-- note --><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10" ' +
  'onload="alert(1)"><script>alert(2)</script><foreignObject><div>x</div></foreignObject>' +
  '<a href="javascript:alert(3)"><rect id="r1" width="5" height="5" fill="red" onclick=\'x()\'/></a>' +
  '<image href="java&#115;cript:alert(4)"/><image href="data:image/png;base64,AAAA"/><use href="data:text/html,hi"/>' +
  '<circle id=c1 r=2 style="fill:url(javascript:alert(5))"/><set attributeName="href" to="#a"/>' +
  '<style>@import url(x.css); .a{fill:red}</style><LINEARGRADIENT id="g"/><text id="t">1 < 2</text>' +
  "<img src=x onerror=alert(7)></svg>";
const cleaned =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><rect id="r1" width="5" height="5" fill="red"/>' +
  '<image/><image href="data:image/png;base64,AAAA"/><use/><circle id="c1" r="2"/><set to="#a"/>' +
  '<style> url(x.css); .a{fill:red}</style><linearGradient id="g"/><text id="t">1 &lt; 2</text></svg>';

test("SVG sanitiser strips scripts, foreign content, handlers and script or document URLs", () => {
  assert.equal(sanitizeSvg(hostile), cleaned);
  assert.equal(sanitizeSvg(cleaned), cleaned);
  assert.equal(
    sanitizeSvg('<svg><script src="x.js"/><g onmouseover="x()"><path d="M0 0"/></g></svg>'),
    '<svg><g><path d="M0 0"/></g></svg>',
  );
  assert.equal(
    sanitizeSvg('<svg><a xlink:href=" JaVa\tScRiPt&colon;x()">t</a></svg>'),
    "<svg>t</svg>",
  );
  assert.equal(
    sanitizeSvg("<svg><img/src=x/onerror=alert(1)></svg>"),
    "<svg>&lt;img/src=x/onerror=alert(1)></svg>",
  );
  assert.equal(sanitizeSvg("<svg><script>never closed"), "<svg>");
  const huge = `<svg><rect fill="&#${"9".repeat(5000)};"/></svg>`;
  assert.equal(sanitizeSvg(huge), huge);
  assert.equal(
    sanitizeSvg('<svg><style>a{background:url("javascript:x")}</style></svg>'),
    "<svg><style></style></svg>",
  );
  assert.equal(
    sanitizeSvg('<svg><text x="1" y=\'2\' fill="a&quot;b">"</text></svg>'),
    '<svg><text x="1" y="2" fill="a&quot;b">"</text></svg>',
  );
});

test("SVG ids list bindable elements once, in document order", () => {
  assert.deepEqual(
    svgIds('<svg id="root"><g id="a"><rect id=\'b\'/><rect id="a"/><rect id="1bad"/></g></svg>'),
    ["root", "a", "b"],
  );
  assert.deepEqual(svgIds('<svg><rect data-id="x"/></svg>'), []);
});

test("SVG bindings map on/off and numeric values onto colours, opacity, rotation, visibility and text", () => {
  const as = (prop: SvgBinding["prop"], extra: Partial<SvgBinding> = {}) => ({
    ...binding,
    prop,
    min: 0,
    max: 100,
    ...extra,
  });
  assert.equal(svgOutput(as("fill"), true), "#00ff00");
  assert.equal(svgOutput(as("stroke"), false), "#000000");
  assert.equal(svgOutput(as("fill"), 50), "#008000");
  assert.equal(svgOutput(as("fill", { offColor: "" }), 20), null);
  assert.equal(svgOutput(as("fill", { offColor: "" }), 80), "#00ff00");
  assert.equal(svgOutput(as("opacity"), 25), "0.25");
  assert.equal(svgOutput(as("opacity"), 500), "1");
  assert.equal(svgOutput(as("rotate", { min: 0, max: 90 }), true), "rotate(90deg)");
  assert.equal(svgOutput(as("rotate", { min: -45, max: 45 }), 10), "rotate(10deg)");
  assert.equal(svgOutput(as("visible"), false), "hidden");
  assert.equal(svgOutput(as("visible", { min: 10, max: 20 }), 15), "visible");
  assert.equal(svgOutput(as("visible", { min: 10, max: 20 }), 25), "hidden");
  assert.equal(svgOutput(as("text"), 12.3456, "°C"), "12.35 °C");
  assert.equal(svgOutput(as("text"), true), "On");
  assert.equal(svgOutput(as("fill"), undefined), null);
  assert.equal(svgOutput(as("opacity"), Number.NaN), null);
  assert.deepEqual(newSvgBinding(["a", "b"], "pump").selector, "#a");
  assert.deepEqual(newSvgBinding([], "pump").selector, "");
});

test("camera snapshots get a cache-busting parameter; streams keep their address", () => {
  assert.equal(cameraSrc("http://cam/mjpeg", 0), "http://cam/mjpeg");
  assert.equal(cameraSrc("/snap.jpg", 5), "/snap.jpg?_sb=5");
  assert.equal(cameraSrc("http://cam/snap?res=hi#x", 7), "http://cam/snap?res=hi&_sb=7#x");
  assert.equal(cameraSrc("", 7), "");
});

test("custom plugins only write writable tags with values of the right type", () => {
  const ok = { type: "uptime_hmi:write", id: 1, tag: "pump", value: true };
  assert.deepEqual(writeRequest(ok, tags), { id: 1, tag: "pump", value: true });
  assert.deepEqual(writeRequest({ ...ok, tag: "target", value: 42 }, tags), {
    id: 1,
    tag: "target",
    value: 42,
  });
  for (const bad of [
    null,
    "x",
    { ...ok, type: "other" },
    { ...ok, id: "1" },
    { ...ok, value: 1 },
    { ...ok, tag: "level", value: 3 },
    { ...ok, tag: "missing" },
    { ...ok, tag: "target", value: Number.POSITIVE_INFINITY },
  ]) {
    assert.equal(writeRequest(bad, tags), null);
  }
  const manifest = {
    id: "p",
    title: "P",
    description: "",
    entry: "widget.js",
    defaultSize: [10, 10] as [number, number],
    props: [
      { key: "rings", label: "Rings", type: "number" as const, default: 2 },
      { key: "glow", label: "Glow", type: "boolean" as const, default: false },
    ],
  };
  assert.deepEqual(withPluginDefaults({ rings: 5, extra: "x" }, manifest), {
    rings: 5,
    glow: false,
    extra: "x",
  });
  const level = tags.find((t) => t.id === "level")!;
  const state = pluginState("Tank", { rings: 5 }, level, { level: 40 }, { text: "#000" });
  assert.equal(state.value, 40);
  assert.equal(state.tag?.id, "level");
  assert.equal(pluginState("Tank", {}, undefined, {}, {}).tag, null);
});

test("an SDK manifest lists fields, size and a palette widget", () => {
  const manifest = {
    id: "fill-meter",
    title: "Fill meter",
    description: "Fill",
    entry: "widget.js",
    defaultSize: [220, 88] as [number, number],
    size: [220, 88] as [number, number],
    bind: "number" as const,
    props: [{ key: "caption", label: "Caption", type: "string" as const, default: "Fill" }],
    fields: [
      { key: "caption", title: "Caption", hold: "text" as const, fallback: "Fill", bindable: true },
    ],
  };
  assert.deepEqual(pluginSize(manifest), [220, 88]);
  assert.equal(pluginFields(manifest)[0].bindable, true);
  assert.deepEqual(pluginBindableKeys({ ...manifest, sdk: true }), ["label", "caption"]);
  assert.equal(isSdkManifest({ ...manifest, sdk: true }), true);
  const widget = createPluginWidget(manifest, emptySource, blankPage("main", "Main"), "base");
  assert.equal(widget.kind, "fill-meter");
  assert.equal(isPluginWidget(widget) ? widget.plugin : "", "fill-meter");
  assert.equal(widget.label, "Fill meter");
});

test("the fill-meter example is a project SDK widget with inspector fields", () => {
  const manifest = JSON.parse(
    readFileSync(
      new URL("../../../../examples/widgets/fill-meter/manifest.json", import.meta.url),
      "utf8",
    ),
  ) as {
    id: string;
    title: string;
    entry: string;
    size: [number, number];
    bind: string;
    fields: { key: string; bindable?: boolean }[];
  };
  const script = readFileSync(
    new URL("../../../../examples/widgets/fill-meter/widget.js", import.meta.url),
    "utf8",
  );
  assert.equal(manifest.id, "fill-meter");
  assert.equal(manifest.entry, "widget.js");
  assert.deepEqual(
    pluginSize({
      id: manifest.id,
      title: manifest.title,
      description: "",
      entry: manifest.entry,
      defaultSize: manifest.size,
      size: manifest.size,
      bind: "number",
      props: [],
    }),
    [220, 88],
  );
  assert.equal(manifest.bind, "number");
  assert.equal(manifest.fields[0].bindable, true);
  assert.equal(manifest.fields[1].key, "tone");
  assert.match(script, /uptime_hmi/);
  assert.match(script, /state\.props\.tone/);
});

test("all four new kinds round-trip and old layouts parse unchanged", () => {
  assert.deepEqual(parseLayout(defaultLayout), defaultLayout);
  const sdk = { ...custom, id: "cus3", kind: "tank-3d", plugin: "tank-3d" };
  for (const widget of [
    svg,
    radial,
    camera,
    custom,
    sdk,
    { ...custom, id: "cus2", tag: "", plugin: "", props: {} },
  ]) {
    assert.deepEqual(parsed(widget), widget);
  }
  assert.deepEqual(parsed({ ...svg, markup: "" }), { ...svg, markup: "" });
  assert.deepEqual(parsed({ ...camera, url: "/cams/1.jpg", refreshMs: 1000 }), {
    ...camera,
    url: "/cams/1.jpg",
    refreshMs: 1000,
  });
});

test("SVG widgets store sanitised markup and validate every binding", () => {
  const stored = parsed({ ...svg, markup: `\n ${hostile} \n` });
  assert.equal(stored.kind === "svg" && stored.markup, cleaned);
  rejects({ ...svg, tag: "pump" });
  rejects({ ...svg, markup: "x".repeat(limits.svgMarkup + 1) });
  rejects({ ...svg, markup: "<div>no drawing</div>" });
  rejects({ ...svg, markup: 42 });
  rejects({ ...svg, fit: "stretch" });
  rejects({ ...svg, bindings: Array.from({ length: limits.svgBindings + 1 }, () => binding) });
  for (const bad of [
    { selector: "lamp" },
    { selector: "#1x" },
    { selector: "#a b" },
    { prop: "href" },
    { tag: "missing" },
    { onColor: "red" },
    { offColor: "#fff" },
    { min: 5, max: 5 },
    { max: Number.NaN },
    { min: "0" },
  ]) {
    rejects({ ...svg, bindings: [{ ...binding, ...bad }] });
  }
  rejects({ ...svg, bindings: [{ ...binding, extra: 1 }] });
  assert.doesNotThrow(() =>
    parsed({
      ...svg,
      bindings: [
        { ...binding, selector: "", prop: "opacity", tag: "flow", onColor: "", offColor: "" },
      ],
    }),
  );
});

test("radial gauges need a numeric tag; cameras accept only safe addresses and bounded refresh", () => {
  const level = tags.find((t) => t.id === "level")!;
  const pump = tags.find((t) => t.id === "pump")!;
  assert.equal(acceptsTag("radial", level), true);
  assert.equal(acceptsTag("radial", pump), false);
  rejects({ ...radial, tag: "pump" });
  rejects({ ...radial, tag: "" });
  for (const url of [
    "javascript:alert(1)",
    "data:image/png;base64,AAAA",
    "//evil.example/cam",
    "ftp://cam/x",
    "http://cam/a b",
    `http://cam/${"x".repeat(limits.imageUrl)}`,
  ]) {
    rejects({ ...camera, url });
  }
  for (const refreshMs of [-1, 100, 249, 60_001, 1.5, "0"]) rejects({ ...camera, refreshMs });
  rejects({ ...camera, tag: "flow" });
  rejects({ ...camera, fit: "" });
});

test("custom widgets name a plugin folder and carry plain props with an optional known tag", () => {
  for (const plugin of ["../x", "Tank", "a/b", ".hidden", "-x", "x".repeat(65)])
    rejects({ ...custom, plugin });
  rejects({ ...custom, tag: "missing" });
  rejects({ ...custom, props: [] });
  rejects({ ...custom, props: { "1x": 1 } });
  rejects({ ...custom, props: { __proto__x: 1 } });
  rejects({ ...custom, props: { a: null } });
  rejects({ ...custom, props: { a: { nested: 1 } } });
  rejects({ ...custom, props: { a: Number.NaN } });
  rejects({ ...custom, props: { a: "line\nbreak" } });
  rejects({ ...custom, props: { a: "x".repeat(limits.customText + 1) } });
  rejects({
    ...custom,
    props: Object.fromEntries(
      Array.from({ length: limits.customProps + 1 }, (_, i) => [`p${i}`, i]),
    ),
  });
  const { plugin: _, ...missing } = custom;
  rejects(missing);
  assert.deepEqual(parsed({ ...custom, tag: "pump" }), { ...custom, tag: "pump" });
});
