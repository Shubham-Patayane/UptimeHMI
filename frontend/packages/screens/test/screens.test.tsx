import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, test, vi } from "vitest";
import type { Alarm } from "@uptimehmi/model/records.ts";
import { defaultStyle, type Layout } from "@uptimehmi/model/screens.ts";
import { emptyPage, layoutOf, make, show, showWidget, values } from "./draw.tsx";

const label = (text: string) => make("label", { label: text, tag: "" });
const pages = (...widgets: Layout["pages"][number]["widgets"][]): Layout => ({
  ...layoutOf(),
  pages: widgets.map((list, i) => ({ ...emptyPage(`p${i + 1}`), widgets: list })),
});

describe("pages", () => {
  test("shows the picked page and offers the others", async () => {
    const setPageId = vi.fn();
    show(pages([label("First")], [label("Second")]), { pageId: "p2", setPageId });
    expect(screen.getByText("Second")).toBeTruthy();
    expect(screen.queryByText("First")).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: /Page p1/ }));
    expect(setPageId).toHaveBeenCalledExactlyOnceWith("p1");
  });

  test("falls back to the first page when the picked one was deleted", () => {
    show(pages([label("First")], [label("Second")]), { pageId: "gone" });
    expect(screen.getByText("First")).toBeTruthy();
  });

  test("leaves out widgets that were parked beside the page", () => {
    show(pages([label("Shown"), { ...label("Parked"), x: -500 }]));
    expect(screen.getByText("Shown")).toBeTruthy();
    expect(screen.queryByText("Parked")).toBeNull();
  });

  test("the Overview always shows the first page, without a page bar", () => {
    show(pages([label("First")], [label("Second")]), { pageId: "p2", startup: true });
    expect(screen.getByText("First")).toBeTruthy();
    expect(screen.queryByRole("group", { name: "Screen pages" })).toBeNull();
  });

  test("shows nothing while another part of the app is open", () => {
    const { container } = show(pages([label("First")]), { visible: false });
    expect(container.textContent).toBe("");
  });
});

describe("page links", () => {
  const link = (mode: string, target = "p2") => make("nav", { label: "Go", mode, target });

  test("open the other page", async () => {
    const { openPage } = show(pages([link("page")], [label("Second")]), { pageId: "p1" });
    await userEvent.click(screen.getByRole("button", { name: /Go/ }));
    expect(openPage).toHaveBeenCalledExactlyOnceWith("p2");
  });

  test("open a pop-up that still writes, and closes with Escape", async () => {
    const toggle = make("toggle", { tag: "pump", label: "Pump" });
    const { onWrite, openPage } = show(pages([link("dialog")], [toggle]), { pageId: "p1" });
    await userEvent.click(screen.getByRole("button", { name: /Go/ }));
    const dialog = screen.getByRole("dialog");
    await userEvent.click(within(dialog).getByRole("switch"));
    expect(onWrite).toHaveBeenCalledExactlyOnceWith("pump", false);
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(openPage).not.toHaveBeenCalled();
  });

  test("say so when the page was deleted", () => {
    show(pages([link("page", "gone")]), { pageId: "p1" });
    expect(screen.getByText("No target")).toBeTruthy();
    expect(screen.getByRole<HTMLButtonElement>("button", { name: /Go/ }).disabled).toBe(true);
  });
});

describe("embedded pages", () => {
  test("show the other page inside this one", () => {
    show(pages([make("embed", { target: "p2" })], [label("Inside")]), { pageId: "p1" });
    expect(screen.getByText("Inside")).toBeTruthy();
  });

  test("two pages that embed each other do not loop", () => {
    const layout = pages(
      [make("embed", { target: "p2" })],
      [label("Inside"), make("embed", { target: "p1" })],
    );
    show(layout, { pageId: "p1" });
    expect(screen.getAllByText("Inside")).toHaveLength(1);
    expect(screen.getByText("Select a page to embed")).toBeTruthy();
  });
});

describe("live values", () => {
  test("follow each update", () => {
    const view = showWidget(make("reading", { tag: "level" }));
    expect(view.container.textContent).toContain("64.2");
    view.update({ values: { ...values, level: 12.3 } });
    expect(view.container.textContent).toContain("12.3");
    view.update({ values: {} });
    expect(view.container.textContent).toContain("No signal");
    expect(view.container.textContent).not.toContain("12.3");
  });

  test.each([
    ["valve", "level", ".sb-pid svg"],
    ["pump", "pump", ".sb-pid svg"],
    ["motor", "pump", ".sb-sym svg"],
    ["sensor", "level", ".sb-sym svg"],
    ["gauge", "level", ".sb-dial svg"],
    ["tank", "level", ".sb-tank svg"],
    ["bar", "level", ".sb-bar svg"],
    ["indicator", "pump", ".sb-state i"],
    ["toggle", "pump", ".sb-state [role=switch]"],
    ["alarm", "pump", ".sb-sym-alarm svg"],
    ["button", "pump", ".sb-sym-button"],
  ] as const)("a %s without a reading keeps its drawing and says so", (kind, tag, drawing) => {
    const { container, update } = showWidget(
      make(kind, { tag, style: { ...defaultStyle, variant: "card" } }),
      { values: {} },
    );
    expect(container.querySelector(drawing)).not.toBeNull();
    expect(container.textContent).toContain("No signal");
    expect(container.querySelector("[data-active=true], [data-on=true]")).toBeNull();
    expect(container.textContent).not.toMatch(/Closed|Stopped|Normal/);
    update({ values });
    expect(container.querySelector(drawing)).not.toBeNull();
    expect(container.textContent).not.toContain("No signal");
  });

  test("a colour rule applies only while its limit is passed", () => {
    const thresholds = [{ op: ">=", value: 60, color: "#ff0000", blink: false }];
    const widget = make("reading", {
      tag: "level",
      style: { ...defaultStyle, thresholds },
    });
    const { container, update } = showWidget(widget);
    expect(container.querySelector(".sb-threshold-hit")).not.toBeNull();
    update({ values: { ...values, level: 59 } });
    expect(container.querySelector(".sb-threshold-hit")).toBeNull();
  });

  test("a formula replaces the value", () => {
    const style = { ...defaultStyle, expression: 'level > 50 ? "Full" : "Low"' };
    const { container, update } = showWidget(make("reading", { tag: "level", style }));
    expect(container.textContent).toContain("Full");
    update({ values: { ...values, level: 10 } });
    expect(container.textContent).toContain("Low");
  });

  test("a value map shows words instead of the number", () => {
    const style = { ...defaultStyle, valueMap: "motor-state" };
    const { container } = showWidget(make("reading", { tag: "level", style }), {
      values: { level: 2 },
    });
    expect(container.textContent).toContain("Fault");
  });

  test("fixed decimals are kept", () => {
    const { container } = showWidget(
      make("reading", { tag: "level", style: { ...defaultStyle, decimals: 3 } }),
    );
    expect(container.textContent).toContain("64.200");
  });
});

test("screen text follows the panel language", () => {
  const layout: Layout = {
    ...layoutOf(label("Tank room")),
    translations: { languages: ["fr"], texts: { "Tank room": { fr: "Salle des cuves" } } },
  };
  const view = show(layout, { lang: "fr" });
  expect(screen.getByText("Salle des cuves")).toBeTruthy();
  view.update({ lang: "en" });
  expect(screen.getByText("Tank room")).toBeTruthy();
});

describe("alarm list", () => {
  const alarm = (id: number, patch: Partial<Alarm> = {}): Alarm => ({
    id,
    ruleId: `r${id}`,
    tag: "level",
    severity: "warning",
    label: `Alarm ${id}`,
    raisedAt: id,
    clearedAt: null,
    clearReason: null,
    ackBy: null,
    ackAt: null,
    ...patch,
  });
  const list = make("alarmlist", { maxRows: 3 });

  test("acknowledges one alarm or all of them", async () => {
    const onAck = vi.fn(() => Promise.resolve());
    showWidget(list, { alarms: [alarm(1), alarm(2)], onAck });
    await userEvent.click(screen.getByRole("button", { name: "Acknowledge Alarm 1 #1" }));
    expect(onAck).toHaveBeenCalledExactlyOnceWith(1);
    onAck.mockClear();
    await userEvent.click(screen.getByRole("button", { name: "Ack all" }));
    expect(onAck).toHaveBeenCalledTimes(2);
  });

  test("a viewer sees alarms but cannot acknowledge", () => {
    showWidget(list, { alarms: [alarm(1)] });
    expect(screen.getByRole<HTMLButtonElement>("button", { name: /Acknowledge/ }).disabled).toBe(
      true,
    );
  });

  test("hides cleared alarms, counts the rest and filters acknowledged ones", async () => {
    const done = { ackBy: "sam", ackAt: 5 };
    showWidget(list, {
      alarms: [alarm(9, { clearedAt: 1 }), alarm(1, done), ...[2, 3, 4].map((id) => alarm(id))],
    });
    expect(screen.queryByText("Alarm 9")).toBeNull();
    expect(screen.getByText("+1 more")).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Unacked" }));
    expect(screen.queryByText("Alarm 1")).toBeNull();
    expect(screen.queryByText(/more/)).toBeNull();
  });
});

test("the data table filters its rows", async () => {
  showWidget(make("table", { columns: ["level", "flow"] }));
  expect(screen.getAllByRole("row")).toHaveLength(3);
  await userEvent.type(screen.getByRole("searchbox"), "tank");
  expect(screen.getAllByRole("row")).toHaveLength(2);
  await userEvent.type(screen.getByRole("searchbox"), "zzz");
  expect(screen.getByText("No tags match.")).toBeTruthy();
});
