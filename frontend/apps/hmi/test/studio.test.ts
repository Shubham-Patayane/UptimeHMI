import assert from "node:assert/strict";
import { test } from "vitest";
import { clampPane, storedPane } from "../src/components/panes.ts";
import {
  dialogTargets,
  fitScale,
  layoutIssues,
  panes,
  stepZoom,
} from "../src/features/designer/studio.ts";
import { blankPage, defaultLayout, type Layout, type Widget } from "@uptimehmi/model/screens.ts";
import { tags } from "@uptimehmi/model/tags.ts";

test("pane widths stay in range and bad stored values fall back to the default", () => {
  const { tree } = panes;
  assert.equal(clampPane(tree, 50), tree.min);
  assert.equal(clampPane(tree, 9999), tree.max);
  assert.equal(clampPane(tree, 260.4), 260);
  assert.equal(clampPane(tree, Number.NaN), tree.initial);
  assert.equal(storedPane(tree, null), tree.initial);
  assert.equal(storedPane(tree, ""), tree.initial);
  assert.equal(storedPane(tree, "wide"), tree.initial);
  assert.equal(storedPane(tree, "300"), 300);
  assert.equal(storedPane(tree, "20"), tree.min);
});

test("zoom steps move to the next preset and fit keeps the whole surface in view up to 1:1", () => {
  assert.equal(stepZoom(1, 1), 1.25);
  assert.equal(stepZoom(1, -1), 0.75);
  assert.equal(stepZoom(0.62, 1), 0.75);
  assert.equal(stepZoom(0.62, -1), 0.5);
  assert.equal(stepZoom(2, 1), 2);
  assert.equal(stepZoom(0.25, -1), 0.25);
  assert.equal(fitScale({ width: 1280, height: 800 }, { width: 640, height: 800 }), 0.5);
  assert.equal(fitScale({ width: 1280, height: 800 }, { width: 1280, height: 200 }), 0.25);
  assert.equal(fitScale({ width: 400, height: 300 }, { width: 2000, height: 2000 }), 1);
  assert.equal(fitScale({ width: 400, height: 300 }, { width: 0, height: 0 }), 1);
});

test("validation issues name each rejected widget and its surface", () => {
  assert.deepEqual(layoutIssues(defaultLayout, tags), []);
  const [page] = defaultLayout.pages;
  const broken = (w: Widget, i: number) => (i === 1 ? { ...w, tag: "missing" } : w);
  const layout: Layout = {
    ...defaultLayout,
    pages: [{ ...page, widgets: page.widgets.map(broken) }, ...defaultLayout.pages.slice(1)],
  };
  const issues = layoutIssues(layout, tags);
  assert.equal(issues.length, 1);
  assert.equal(issues[0].scope, `page:${page.id}`);
  assert.equal(issues[0].widget, page.widgets[1].id);
  assert.match(issues[0].message, /Invalid widget binding/);
});

test("layout-wide problems are reported once without a widget", () => {
  const twin = { ...blankPage("b", defaultLayout.pages[0].name), useTemplate: false };
  const issues = layoutIssues({ ...defaultLayout, pages: [...defaultLayout.pages, twin] }, tags);
  assert.deepEqual(issues, [{ message: "Give each page a different name", scope: "layout" }]);
});

test("dialog targets are pages opened as pop-ups by page links or buttons", () => {
  const nav = (target: string, mode: "page" | "dialog"): Widget => ({
    id: `n-${target}`,
    kind: "nav",
    label: "",
    tag: "",
    layer: "base",
    x: 0,
    y: 0,
    w: 100,
    h: 50,
    target,
    mode,
  });
  const pages = ["a", "b", "c"].map((id) => blankPage(id, id.toUpperCase()));
  pages[0].widgets = [nav("c", "dialog"), nav("b", "page"), nav("gone", "dialog")];
  assert.deepEqual(dialogTargets({ pages, components: [], template: null }), ["c"]);
});
