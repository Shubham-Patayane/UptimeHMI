import assert from "node:assert/strict";
import { test } from "vitest";
import { blankPage, parseLayout, type Page } from "@uptimehmi/model/screens.ts";
import { templateFromPreset } from "@uptimehmi/screens/layout/templates.ts";

const pages = [blankPage("boiler", "Boiler"), blankPage("pumps", "Pumps")];
const links = (list: Page[]) =>
  templateFromPreset(list, "Plant").widgets.filter((w) => w.kind === "nav");

test("the preset has a header, title, page links, footer and clock that pass layout validation", () => {
  const template = templateFromPreset(pages, "Plant overview");
  assert.deepEqual(
    template.widgets.map((w) => w.kind),
    ["rect", "label", "nav", "nav", "separator", "clock"],
  );
  assert.equal(template.widgets[1].label, "Plant overview");
  assert.equal(new Set(template.widgets.map((w) => w.id)).size, template.widgets.length);
  assert.doesNotThrow(() => parseLayout({ pages, components: [], template }));
});

test("page links end at the right margin", () => {
  const navs = links(pages);
  assert.deepEqual(
    navs.map((w) => w.kind === "nav" && w.target),
    ["boiler", "pumps"],
  );
  assert.equal(navs[1].x + navs[1].w, pages[0].width - 20);
});

test("page links that do not fit a narrow screen are left out", () => {
  assert.equal(links(pages.map((p) => ({ ...p, width: 390, height: 844 }))).length, 0);
});

test("a blank title falls back to a general one", () => {
  assert.equal(templateFromPreset(pages, "   ").widgets[1].label, "Plant");
});
