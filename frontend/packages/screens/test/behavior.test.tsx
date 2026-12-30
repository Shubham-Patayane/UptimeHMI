import { act, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test } from "vitest";
import { isControl, takesClick, type WidgetBehavior } from "@uptimehmi/model/behavior.ts";
import type { Component, Kind, Layout } from "@uptimehmi/model/screens.ts";
import { makeComponent, pageTags, widgetTags } from "@uptimehmi/screens/layout/components.ts";
import { emptyPage, layoutOf, make, show, values } from "./draw.tsx";

const widget = (kind: Kind, behavior: WidgetBehavior, patch: object = {}) =>
  make(kind, { id: kind, label: `The ${kind}`, behavior, ...patch });
const name = (text: string | RegExp) => ({ name: text });

test("a widget shows only while its tag has the chosen state", () => {
  const on = widget("label", { showWhile: { tag: "pump", on: true } }, { label: "Runs" });
  const off = {
    ...on,
    id: "off",
    label: "Stopped",
    behavior: { showWhile: { tag: "pump", on: false } },
  };
  const { update } = show(layoutOf(on, off));
  expect(screen.queryByText("Runs")).toBeTruthy();
  expect(screen.queryByText("Stopped")).toBeNull();
  update({ values: { ...values, pump: false } });
  expect(screen.queryByText("Runs")).toBeNull();
  expect(screen.queryByText("Stopped")).toBeTruthy();
  // Without a reading nobody knows the state, so neither shows.
  update({ values: {} });
  expect(screen.queryByText("Runs")).toBeNull();
  expect(screen.queryByText("Stopped")).toBeNull();
});

test("asks before writing, and writes only after a yes", async () => {
  const { onWrite } = show(layoutOf(widget("toggle", { confirm: true }, { tag: "pump" })));
  await userEvent.click(screen.getByRole("switch"));
  expect(screen.getByRole("dialog").textContent).toMatch(/Set .+ to Off\?/);
  expect(onWrite).not.toHaveBeenCalled();
  await userEvent.keyboard("{Escape}");
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(onWrite).not.toHaveBeenCalled();
  await userEvent.click(screen.getByRole("switch"));
  await userEvent.click(screen.getByRole("button", name("Write")));
  await waitFor(() => expect(onWrite).toHaveBeenCalledExactlyOnceWith("pump", false));
});

test("a question goes away with the page it was asked on", async () => {
  const { onWrite, update } = show(layoutOf(widget("toggle", { confirm: true }, { tag: "pump" })));
  await userEvent.click(screen.getByRole("switch"));
  update({ visible: false });
  update({ visible: true });
  await act(async () => {});
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(onWrite).not.toHaveBeenCalled();
});

test("only the chosen roles may use a control", () => {
  const layout = layoutOf(widget("toggle", { roles: ["engineer", "admin"] }, { tag: "pump" }));
  const control = () => screen.getByRole<HTMLButtonElement>("switch");
  const { update } = show(layout, { role: "operator" });
  expect(control().disabled).toBe(true);
  expect(screen.getByTitle("Only for engineer and admin")).toBeTruthy();
  update({ role: "engineer" });
  expect(control().disabled).toBe(false);
});

test("a preset picker keeps to its roles too", () => {
  const load = () => screen.getByRole<HTMLButtonElement>("button", name("Load"));
  const options = { presets: ["One"], onApply: () => Promise.resolve() };
  const layout = layoutOf(widget("recipe", { roles: ["admin"] }));
  const { update } = show(layout, { ...options, role: "operator" });
  expect(load().disabled).toBe(true);
  update({ role: "admin" });
  expect(load().disabled).toBe(false);
});

test("a control refuses values outside its own range", async () => {
  const button = widget(
    "button",
    { min: 10, max: 40 },
    { tag: "target", action: "write", writeValue: 60, label: "Too much" },
  );
  const fits = { ...button, id: "fits", writeValue: 30, label: "Fits" };
  const { onWrite } = show(layoutOf(button, fits));
  await userEvent.click(screen.getByRole("button", name(/Too much/)));
  expect(onWrite).not.toHaveBeenCalled();
  await userEvent.click(screen.getByRole("button", name(/Fits/)));
  expect(onWrite).toHaveBeenCalledExactlyOnceWith("target", 30);
});

test("a click opens a page, a pop-up or the trend", async () => {
  const click = (action: "page" | "dialog" | "trend", target = "") =>
    widget("reading", { click: { action, target } }, { id: action, tag: "level" });
  const { openPage } = show({
    ...layoutOf(click("page", "second"), click("dialog", "third"), click("trend")),
    pages: [
      {
        ...emptyPage(),
        widgets: [click("page", "second"), click("dialog", "third"), click("trend")],
      },
      { ...emptyPage("second") },
      { ...emptyPage("third") },
    ],
  });
  await userEvent.click(screen.getByRole("button", name("Open Page second")));
  expect(openPage).toHaveBeenCalledExactlyOnceWith("second");
  await userEvent.click(screen.getByRole("button", name("Open Page third")));
  expect(screen.getByRole("dialog", name("Page third"))).toBeTruthy();
  await userEvent.keyboard("{Escape}");
  await userEvent.click(screen.getByRole("button", name(/^Trend of/)));
  expect(screen.getByRole("dialog").textContent).toContain("15 min");
});

test("a click without its page does nothing", () => {
  show(layoutOf(widget("label", { click: { action: "page", target: "gone" } })));
  expect(screen.queryByRole("button", name(/^Open/))).toBeNull();
});

test("Escape closes the question, not the pop-up below it", async () => {
  const link = make("nav", { id: "link", target: "second", mode: "dialog", label: "Open it" });
  const toggle = widget("toggle", { confirm: true }, { tag: "pump" });
  show({
    ...layoutOf(link),
    pages: [
      { ...emptyPage(), widgets: [link] },
      { ...emptyPage("second"), widgets: [toggle] },
    ],
  });
  await userEvent.click(screen.getByRole("button", name(/Open it/)));
  await userEvent.click(screen.getByRole("switch"));
  expect(screen.getAllByRole("dialog")).toHaveLength(2);
  await userEvent.keyboard("{Escape}");
  expect(screen.getAllByRole("dialog")).toHaveLength(1);
  expect(screen.getByRole("dialog", name("Page second"))).toBeTruthy();
});

test("the tag of the visibility counts as used, and a component brings its own", () => {
  const lamp = widget("label", { showWhile: { tag: "pump", on: true } }, { label: "Runs" });
  expect(widgetTags(lamp)).toContain("pump");
  const layout: Layout = layoutOf(lamp);
  expect(pageTags(layout, layout.pages[0])).toContain("pump");
  const component: Component = {
    id: "motor",
    name: "Motor",
    width: 200,
    height: 100,
    params: [{ id: "run", name: "Run", type: "boolean", writable: false }],
    layers: emptyPage().layers,
    widgets: [{ ...lamp, behavior: { showWhile: { tag: "$run", on: true } } }],
  };
  const part = (id: string, run: string) =>
    make("label", { id, kind: "component", component: "motor", bindings: { run } });
  show({ ...layoutOf(part("a", "pump"), part("b", "drain")), components: [component] });
  expect(screen.getAllByText("Runs")).toHaveLength(1);
});

test("a selection made into a component keeps its visibility", () => {
  const lamp = widget("label", { showWhile: { tag: "pump", on: true } });
  const pump = { ...emptyTag, id: "pump", label: "Pump", type: "boolean" as const };
  const made = makeComponent([lamp], [pump], [], { component: "c", instance: "i" });
  expect(made.component.widgets[0].behavior?.showWhile?.tag).toMatch(/^\$/);
  expect(Object.values(made.instance.bindings)).toEqual(["pump"]);
});
const emptyTag = { label: "", unit: "", min: 0, max: 1, writable: false };

test("controls keep their own click", () => {
  for (const kind of ["toggle", "setpoint", "button", "slider", "dropdown", "recipe"])
    expect([kind, isControl(kind), takesClick(kind)]).toEqual([kind, true, false]);
  for (const kind of ["reading", "gauge", "label", "rect", "pump", "image", "component", "badge"])
    expect([kind, isControl(kind), takesClick(kind)]).toEqual([kind, false, true]);
});
