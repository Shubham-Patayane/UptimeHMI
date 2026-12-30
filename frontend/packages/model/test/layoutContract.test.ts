import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "vitest";
import {
  extraWidgetKeys,
  limits,
  pluginPattern,
  widgetKeys,
} from "@uptimehmi/model/layoutSchema.ts";
import { catalogKinds } from "@uptimehmi/model/widget-kinds.ts";
import { defaultLayout, defaultStyle, parseLayout } from "@uptimehmi/model/screens.ts";
import { layoutCases } from "./vectors.ts";

const schema = JSON.parse(
  readFileSync(new URL("../../../../contracts/layout.json", import.meta.url), "utf8"),
) as {
  limits: typeof limits;
  widgetKeys: typeof widgetKeys;
  pluginPattern: string;
};

test("layoutSchema literals match contracts/layout.json", () => {
  assert.deepEqual(limits, schema.limits);
  assert.deepEqual(widgetKeys, schema.widgetKeys);
  assert.equal(pluginPattern.source, schema.pluginPattern);
  assert.deepEqual(
    [...catalogKinds],
    JSON.parse(
      readFileSync(new URL("../../../../contracts/widget-cards.json", import.meta.url), "utf8"),
    ).map((card: { kind: string }) => card.kind),
  );
});

test("plugin kinds take plugin keys and unknown kinds take none", () => {
  assert.deepEqual(extraWidgetKeys("custom"), ["plugin", "props"]);
  assert.deepEqual(extraWidgetKeys("tank-3d"), ["plugin", "props"]);
  assert.deepEqual(extraWidgetKeys("not a kind"), []);
  assert.deepEqual(extraWidgetKeys("tank"), []);
});

test.each(layoutCases())("layouts, like the station: $why", ({ input, output, error }) => {
  if (error === undefined) assert.deepEqual(parseLayout(input), output);
  else assert.throws(() => parseLayout(input), { message: error });
});

test("layout parser still rejects a bad page size and an unknown kind", () => {
  const page = defaultLayout.pages[0];
  assert.throws(
    () =>
      parseLayout({
        ...defaultLayout,
        pages: [{ ...page, width: 10 }],
      }),
    Error,
  );
  assert.throws(
    () =>
      parseLayout({
        pages: [
          {
            ...page,
            widgets: [
              {
                id: "bad",
                kind: "not-a-kind",
                label: "X",
                tag: "",
                layer: page.layers[0].id,
                x: 20,
                y: 20,
                w: 80,
                h: 40,
                style: defaultStyle,
              },
            ],
          },
        ],
        components: [],
        template: null,
      }),
    Error,
  );
});
