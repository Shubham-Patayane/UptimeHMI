import assert from "node:assert/strict";
import { test } from "vitest";
import { changeSource } from "../src/features/opc/opcProject.ts";
import { createWidget } from "@uptimehmi/screens/layout/createWidget.ts";
import { demoEndpoint, emptySource, type Mapping } from "@uptimehmi/model/opc.ts";
import { defaultSize, defaultStyle, limits, parseLayout } from "@uptimehmi/model/screens.ts";
import { tags } from "@uptimehmi/model/tags.ts";
import { page, withWidgets } from "@uptimehmi/model/testing.ts";
import { mapped } from "./mappedFlow.ts";

test("image, clock, alarm list and table widgets carry no tag and round-trip their settings", () => {
  const at = { tag: "", layer: "process", y: 20 };
  const box = (kind: "image" | "clock" | "alarmlist" | "table", x: number) => ({
    ...at,
    id: kind,
    kind,
    label: kind,
    x,
    w: defaultSize[kind][0],
    h: defaultSize[kind][1],
  });
  const pixel = "data:image/png;base64,iVBORw0KGgo=";
  const widgets = [
    { ...box("image", 20), src: "", fit: "contain" },
    { ...box("clock", 440), format: "24h" },
    { ...box("alarmlist", 640), maxRows: 8 },
    { ...box("table", 20), y: 300, columns: [] },
  ];
  assert.deepEqual(parseLayout(withWidgets(...widgets)), withWidgets(...widgets));
  assert.deepEqual(
    [defaultSize.image, defaultSize.clock, defaultSize.alarmlist, defaultSize.table],
    [
      [400, 260],
      [180, 64],
      [380, 200],
      [420, 220],
    ],
  );
  const [image, clock, alarms, table] = widgets;
  for (const w of widgets) {
    for (const tag of ["level", "pump", "missing", null]) {
      assert.throws(
        () => parseLayout(withWidgets({ ...w, tag })),
        new RegExp(`${w.kind} widget .* has no tag`),
      );
    }
    assert.throws(() => parseLayout(withWidgets({ ...w, extra: 1 })), /fields/);
  }
  for (const src of [
    pixel,
    "https://plant.example/p&id.png?v=2",
    "http://10.0.0.5/a.svg",
    "/static/plant.webp",
    "/",
    `data:image/svg+xml;base64,${"A".repeat(limits.imageData - 26)}`,
    `https://x/${"a".repeat(limits.imageUrl - 10)}`,
  ]) {
    for (const fit of ["contain", "cover", "fill"]) {
      const input = withWidgets({ ...image, src, fit });
      assert.deepEqual(parseLayout(input), input);
    }
  }
  for (const src of [
    "javascript:alert(1)",
    "data:text/html;base64,PHA+",
    "data:image/png,raw",
    "//evil.example/a.png",
    "https://",
    "https://a b",
    "ftp://x/a.png",
    "plant.png",
    " /a.png",
    "/a.png\n",
    null,
    3,
    `data:image/png;base64,${"A".repeat(limits.imageData - 21)}`,
    `https://x/${"a".repeat(limits.imageUrl - 9)}`,
  ]) {
    assert.throws(() => parseLayout(withWidgets({ ...image, src })), /Image source/);
  }
  for (const fit of ["", "stretch", "Contain", null])
    assert.throws(() => parseLayout(withWidgets({ ...image, fit })), /Image fit/);
  for (const format of ["12h", "datetime"]) {
    assert.deepEqual(
      parseLayout(withWidgets({ ...clock, format })),
      withWidgets({ ...clock, format }),
    );
  }
  for (const format of ["24H", "iso", "", null])
    assert.throws(() => parseLayout(withWidgets({ ...clock, format })), /Clock format/);
  for (const maxRows of [1, limits.alarmRows]) {
    assert.deepEqual(
      parseLayout(withWidgets({ ...alarms, maxRows })),
      withWidgets({ ...alarms, maxRows }),
    );
  }
  for (const maxRows of [0, 51, 2.5, "8", true, NaN, null]) {
    assert.throws(() => parseLayout(withWidgets({ ...alarms, maxRows })), /Alarm list rows/);
  }
  const columns = tags.map((t) => t.id);
  assert.deepEqual(
    parseLayout(withWidgets({ ...table, columns })),
    withWidgets({ ...table, columns }),
  );
  const opcFlow: Mapping = { ...tags[1], id: "ua_flow", node: "ns=1;s=Flow", writable: false };
  const mappedTable = withWidgets({ ...table, columns: [opcFlow.id] });
  assert.deepEqual(parseLayout(mappedTable, [...tags, opcFlow]), mappedTable);
  const wide = Array.from({ length: limits.tableColumns + 1 }, (_, i) => ({
    ...tags[0],
    id: `t${i}`,
  }));
  assert.deepEqual(
    parseLayout(withWidgets({ ...table, columns: wide.slice(1).map((t) => t.id) }), wide),
    withWidgets({ ...table, columns: wide.slice(1).map((t) => t.id) }),
  );
  for (const bad of [["missing"], ["level", "level"], [1], "level", null, wide.map((t) => t.id)]) {
    assert.throws(
      () => parseLayout(withWidgets({ ...table, columns: bad }), wide.concat(tags)),
      /Table columns/,
    );
  }
});

test("new image, clock, alarm list and table widgets start with their defaults and no tag", () => {
  const blank = { ...page, widgets: [] };
  const made = (["image", "clock", "alarmlist", "table"] as const).map((kind) =>
    createWidget(kind, emptySource, blank, "process"),
  );
  assert.deepEqual(
    made,
    [
      {
        kind: "image",
        tag: "",
        layer: "process",
        w: 400,
        h: 260,
        style: defaultStyle,
        src: "",
        fit: "contain",
      },
      {
        kind: "clock",
        tag: "",
        layer: "process",
        w: 180,
        h: 64,
        style: defaultStyle,
        format: "24h",
      },
      {
        kind: "alarmlist",
        tag: "",
        layer: "process",
        w: 380,
        h: 200,
        style: defaultStyle,
        maxRows: 8,
      },
      {
        kind: "table",
        tag: "",
        layer: "process",
        w: 420,
        h: 220,
        style: defaultStyle,
        columns: [],
      },
    ].map((expected, i) => ({
      ...expected,
      id: made[i].id,
      label: made[i].label,
      x: made[i].x,
      y: made[i].y,
    })),
  );
  assert.deepEqual(parseLayout({ pages: [{ ...blank, widgets: made }] }).pages[0].widgets, made);
});

test("a tag that a table shows cannot be removed", () => {
  const source = { endpoint: demoEndpoint, tags: [mapped] };
  const table = {
    id: "values",
    kind: "table",
    tag: "",
    label: "Tag values",
    layer: "process",
    x: 20,
    y: 300,
    w: 420,
    h: 220,
    columns: ["level", mapped.id],
  };
  const layout = parseLayout(withWidgets(table), [...tags, mapped]);
  assert.throws(() => changeSource(layout, source, { ...source, tags: [] }), /is used on/);
});
