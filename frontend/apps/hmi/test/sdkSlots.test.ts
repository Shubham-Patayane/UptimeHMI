import { expect, test } from "vitest";
import { defaultLayout, parseLayout, type Widget } from "@uptimehmi/model/screens.ts";
import { tags } from "@uptimehmi/model/tags.ts";
import { makeComponent, pageTags, widgetTags } from "@uptimehmi/screens/layout/components.ts";
import { createPluginWidget } from "@uptimehmi/screens/layout/createWidget.ts";
import { emptySource } from "@uptimehmi/model/opc.ts";
import { mergeWidgets, pluginCategory } from "@uptimehmi/screens/plugins/customWidgets.ts";
import { defineWidget } from "@uptimehmi/widget-sdk";

const definition = defineWidget({
  id: "acme-pair",
  title: "Pair",
  description: "",
  category: "Acme",
  size: [160, 80],
  slots: { flow: { title: "Flow", bind: "number" } },
  fields: {},
  Face: () => null,
});
const [manifest] = mergeWidgets([], [definition]);
const page = defaultLayout.pages[0];
const widget = {
  ...page.widgets[0],
  id: "pair",
  kind: "acme-pair",
  tag: "level",
  plugin: "acme-pair",
  props: {},
  binds: { flow: { from: "tag", tag: "flow" } },
} as unknown as Widget;

test("a page with slot tags saves, and asks the station for those tags", () => {
  const layout = parseLayout({ ...defaultLayout, pages: [{ ...page, widgets: [widget] }] }, tags);
  const saved = layout.pages[0];
  expect(saved.widgets[0].binds).toEqual({ flow: { from: "tag", tag: "flow" } });
  expect(pageTags(layout, saved, () => manifest.tags ?? null)).toEqual(
    expect.arrayContaining(["level", "flow"]),
  );
});

test("a slot tag becomes a parameter when the widget joins a component", () => {
  expect(widgetTags(widget)).toEqual(["level", "flow"]);
  const { component } = makeComponent([widget], tags, [], { component: "c1", instance: "i1" });
  expect(component.params.map((param) => param.id)).toEqual(["level", "flow"]);
  expect(component.widgets[0].binds?.flow).toEqual({ from: "tag", tag: "$flow" });
});

test("the category reaches the library, and installed widgets stay under Custom", () => {
  expect(pluginCategory(manifest)).toBe("Acme");
  expect(pluginCategory({ ...manifest, native: undefined })).toBe("Custom");
});

test("a new widget starts on a matching tag, or on none when its tag is optional", () => {
  const blank = { ...page, widgets: [] };
  const needsNumber = { ...manifest, bind: "number" as const };
  const first = createPluginWidget(needsNumber, emptySource, blank, "process").tag;
  expect(tags.find((tag) => tag.id === first)?.type).toBe("number");
  const optional = { ...manifest, bind: "optional" as const };
  expect(createPluginWidget(optional, emptySource, blank, "process").tag).toBe("");
});
