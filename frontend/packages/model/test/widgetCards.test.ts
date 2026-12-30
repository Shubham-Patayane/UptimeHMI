import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "vitest";
import { applyBinds, parseBinds } from "@uptimehmi/model/binds.ts";
import { acceptsTag, defaultStyle, kinds, parseLayout } from "@uptimehmi/model/screens.ts";
import { tags } from "@uptimehmi/model/tags.ts";
import { catalogKinds, packedCatalogKinds } from "@uptimehmi/model/widget-kinds.ts";
import {
  cardKeys,
  cardKinds,
  cardOf,
  packedFaces,
  parseCardProps,
  shownFields,
  widgetCards,
} from "@uptimehmi/model/widgetCards.ts";

test("every built-in kind has a card, and packed cards name a face", () => {
  assert.deepEqual(cardKinds(), [...kinds]);
  assert.equal(widgetCards.length, kinds.length);
  assert.equal(cardOf("reading")?.title, "Reading");
  assert.deepEqual(cardOf("label")?.size, [200, 40]);
  assert.deepEqual(cardKeys("button"), ["action", "target", "writeValue"]);
  assert.deepEqual(cardKeys("nav"), ["target", "mode"]);
  assert.deepEqual(cardKeys("clock"), ["format"]);
  assert.deepEqual(cardKeys("trend"), ["minutes"]);
  assert.deepEqual(cardKeys("reading"), []);
  assert.equal(cardOf("badge")?.packed, true);
  assert.equal(cardOf("badge")?.face, "chip");
  for (const card of widgetCards.filter((item) => item.packed)) {
    assert.equal(card.packed, true);
    assert.ok(card.face && packedFaces.includes(card.face));
    assert.deepEqual(cardKeys(card.kind), ["props"]);
    const props = parseCardProps({}, card);
    const page = {
      id: "main",
      name: "Main",
      width: 1280,
      height: 800,
      scaling: "fit-width" as const,
      useTemplate: true,
      layers: [{ id: "base", name: "Base", tag: "", locked: false }],
      widgets: [
        {
          id: card.kind,
          kind: card.kind,
          label: card.title,
          tag:
            card.bind === "none" || card.bind === "optional"
              ? ""
              : card.bind === "boolean" || card.bind === "writable"
                ? "pump"
                : "level",
          layer: "base",
          x: 20,
          y: 20,
          w: card.size[0],
          h: card.size[1],
          style: defaultStyle,
          props,
        },
      ],
    };
    const layout = parseLayout({ pages: [page], components: [], template: null }, tags);
    assert.equal(layout.pages[0].widgets[0].kind, card.kind);
  }
  assert.equal(cardOf("tank")?.title, "Tank");
  assert.equal(cardOf("svg")?.group, "Custom");
});

test("the button card shows target or value from the chosen action", () => {
  const card = cardOf("button")!;
  assert.deepEqual(
    shownFields(card, { action: "nav" }).map((field) => field.key),
    ["action", "target"],
  );
  assert.deepEqual(
    shownFields(card, { action: "write" }).map((field) => field.key),
    ["action", "writeValue"],
  );
  assert.deepEqual(
    shownFields(card, { action: "toggle" }).map((field) => field.key),
    ["action"],
  );
});

test("card props reject unknown fields and keep declared defaults", () => {
  const card = cardOf("badge")!;
  assert.deepEqual(parseCardProps({}, card), { caption: "OK", tone: "ok" });
  assert.throws(() => parseCardProps({ extra: 1 }, card), /Unexpected/);
});

test("packed faces are the original chip, readout, lamp, bar and button set", () => {
  assert.deepEqual([...packedFaces], ["chip", "readout", "lamp", "bar", "button"]);
  for (const card of widgetCards.filter((item) => item.packed))
    assert.ok(card.face && packedFaces.includes(card.face));
});

test("a new packed card is listed with the built-in kinds", () => {
  assert.ok(kinds.includes("badge"));
  assert.equal(
    cardOf("badge")?.fields.some((field) => field.key === "caption" && field.bindable),
    true,
  );
  assert.deepEqual(
    cardOf("nav")?.fields.map((field) => field.key),
    ["target", "mode"],
  );
});

test("kind literals are generated from the shared catalog", () => {
  const catalog = JSON.parse(
    readFileSync(new URL("../../../../contracts/widget-cards.json", import.meta.url), "utf8"),
  ) as { kind: string; packed?: boolean }[];
  assert.deepEqual(
    [...catalogKinds],
    catalog.map((card) => card.kind),
  );
  assert.deepEqual(
    [...packedCatalogKinds],
    catalog.filter((card) => card.packed).map((card) => card.kind),
  );
  assert.deepEqual(
    cardKinds(),
    catalog.map((card) => card.kind),
  );
});

test("a packed kind and a drawn kind parse from their cards", () => {
  assert.equal(cardOf("badge")?.packed, true);
  assert.equal(cardOf("sightglass")?.packed, false);
  assert.equal(cardOf("sightglass")?.bind, "number");
  const page = {
    id: "main",
    name: "Main",
    width: 1280,
    height: 800,
    scaling: "fit-width" as const,
    useTemplate: true,
    layers: [{ id: "base", name: "Base", tag: "", locked: false }],
    widgets: [
      {
        id: "g1",
        kind: "badge",
        label: "Status",
        tag: "",
        layer: "base",
        x: 20,
        y: 20,
        w: 160,
        h: 48,
        style: defaultStyle,
        props: { caption: "OK", tone: "ok" },
      },
      {
        id: "s1",
        kind: "sightglass",
        label: "Level",
        tag: "level",
        layer: "base",
        x: 200,
        y: 20,
        w: 120,
        h: 200,
        style: defaultStyle,
      },
    ],
  };
  const layout = parseLayout({ pages: [page], components: [], template: null }, tags);
  assert.deepEqual(
    layout.pages[0].widgets.map((widget) => widget.kind),
    ["badge", "sightglass"],
  );
  const level = tags.find((tag) => tag.id === "level")!;
  const pump = tags.find((tag) => tag.id === "pump")!;
  assert.equal(acceptsTag("sightglass", level), true);
  assert.equal(acceptsTag("sightglass", pump), false);
});

test("existing reading, label, indicator and button widgets still parse", () => {
  const page = {
    id: "main",
    name: "Main",
    width: 1280,
    height: 800,
    scaling: "fit-width",
    useTemplate: true,
    layers: [{ id: "base", name: "Base", tag: "", locked: false }],
    widgets: [
      {
        id: "r1",
        kind: "reading",
        label: "Level",
        tag: "level",
        layer: "base",
        x: 20,
        y: 20,
        w: 200,
        h: 110,
        style: defaultStyle,
      },
      {
        id: "l1",
        kind: "label",
        label: "Text",
        tag: "",
        layer: "base",
        x: 20,
        y: 150,
        w: 200,
        h: 40,
        style: defaultStyle,
      },
      {
        id: "i1",
        kind: "indicator",
        label: "Pump",
        tag: "pump",
        layer: "base",
        x: 20,
        y: 210,
        w: 180,
        h: 30,
        style: defaultStyle,
      },
      {
        id: "b1",
        kind: "button",
        label: "Start",
        tag: "pump",
        layer: "base",
        x: 20,
        y: 260,
        w: 140,
        h: 30,
        action: "toggle",
        target: "",
        writeValue: 1,
        style: defaultStyle,
      },
    ],
  };
  const layout = parseLayout({ pages: [page], components: [], template: null }, tags);
  assert.deepEqual(
    layout.pages[0].widgets.map((widget) => widget.kind),
    ["reading", "label", "indicator", "button"],
  );
});

test("a packed badge is accepted and a bound caption follows a tag", () => {
  const page = {
    id: "main",
    name: "Main",
    width: 1280,
    height: 800,
    scaling: "fit-width" as const,
    useTemplate: true,
    layers: [{ id: "base", name: "Base", tag: "", locked: false }],
    widgets: [
      {
        id: "g1",
        kind: "badge",
        label: "Status",
        tag: "",
        layer: "base",
        x: 20,
        y: 20,
        w: 160,
        h: 48,
        style: defaultStyle,
        props: { caption: "OK", tone: "ok" },
        binds: { caption: { from: "tag", tag: "level" } },
      },
    ],
  };
  const layout = parseLayout({ pages: [page], components: [], template: null }, tags);
  const badge = layout.pages[0].widgets[0];
  assert.equal(badge.kind, "badge");
  assert.equal(badge.kind === "badge" && badge.props.caption, "OK");
  const shown = applyBinds(badge, { level: 44 }, "operator");
  assert.equal(shown.kind === "badge" && shown.props.caption, "44");
});

test("property bindings keep existing tag bindings and accept tag, expr and role sources", () => {
  const page = {
    id: "main",
    name: "Main",
    width: 1280,
    height: 800,
    scaling: "fit-width" as const,
    useTemplate: true,
    layers: [{ id: "base", name: "Base", tag: "", locked: false }],
    widgets: [
      {
        id: "r1",
        kind: "reading",
        label: "Level",
        tag: "level",
        layer: "base",
        x: 20,
        y: 20,
        w: 200,
        h: 110,
        style: defaultStyle,
        binds: { label: { from: "expr", expr: "level" } },
      },
    ],
  };
  const layout = parseLayout({ pages: [page], components: [], template: null }, tags);
  assert.equal(layout.pages[0].widgets[0].tag, "level");
  assert.deepEqual(layout.pages[0].widgets[0].binds, { label: { from: "expr", expr: "level" } });
  assert.deepEqual(parseBinds({ label: { from: "role", role: "operator" } }, tags), {
    label: { from: "role", role: "operator" },
  });
  assert.equal(applyBinds(layout.pages[0].widgets[0], { level: 44 }, "operator").label, "44");
});
