import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, test, vi } from "vitest";
import { tankAlarms, type AlarmRule } from "@uptimehmi/model/alarms.ts";
import { emptySource } from "@uptimehmi/model/opc.ts";
import { blankPage, type Kind, type Layout, type Widget } from "@uptimehmi/model/screens.ts";
import { createWidget } from "@uptimehmi/screens/layout/createWidget.ts";
import type { ScreenEnv } from "@uptimehmi/screens/stage/draw.tsx";
import { mockApi } from "../../../testing/api.ts";
import { Designer } from "../src/features/designer/Designer.tsx";

beforeEach(() => {
  mockApi({ "custom-widgets": [] });
});

const at = 1_700_000_000_000;

/** The designer with one widget selected. */
async function open(kind: Kind, patch: object = {}, accept = true) {
  const page = blankPage("main", "Main");
  const widget = {
    ...createWidget(kind, emptySource, page, page.layers[0].id),
    ...patch,
  } as Widget;
  const layout: Layout = {
    pages: [{ ...page, widgets: [widget] }, blankPage("second", "Second")],
    components: [],
    template: null,
  };
  const live: ScreenEnv = {
    layout,
    source: emptySource,
    values: { level: 50, pump: true },
    history: [],
    at,
    online: true,
    status: { state: "online", message: "", lastRead: null, faults: {} },
    quality: { pump: { status: "Good", sourceAt: at, good: true, stale: false } },
    plcLock: "",
    presets: [],
    alarms: [],
  };
  const onSave = vi.fn<(layout: Layout) => Promise<void>>(() => Promise.resolve());
  const saveAlarms = vi.fn<(rules: AlarmRule[]) => Promise<void>>(() => Promise.resolve());
  render(
    <Designer
      layout={layout}
      live={live}
      alarmRules={{ list: tankAlarms, save: saveAlarms }}
      pageId="main"
      setPageId={vi.fn()}
      visible
      online
      onSave={onSave}
      onDraft={vi.fn()}
      render={(w) => <span>{w.label}</span>}
    />,
  );
  await act(async () => {});
  if (accept) await userEvent.click(screen.getByRole("button", { name: "Start editing" }));
  return {
    saveAlarms,
    saved: async () => {
      await userEvent.click(screen.getByRole("button", { name: "Save" }));
      return onSave.mock.calls.at(-1)![0].pages[0].widgets[0].behavior;
    },
  };
}

/** Nothing is left to save: the draft is the published layout again. */
const unchanged = () => screen.getByRole<HTMLButtonElement>("button", { name: "Save" }).disabled;
const panel = () => within(screen.getByRole("complementary", { name: "Properties" }));
const titles = () =>
  [...document.querySelectorAll(".sb-insp-sec > summary")].map((item) => item.textContent);

test("the editor opens after its notice is accepted", async () => {
  await open("reading", { tag: "level" }, false);
  expect(screen.getByRole("dialog").textContent).toContain("Controls are disabled");
  await userEvent.click(screen.getByRole("button", { name: "Back to screens" }));
  expect(location.hash).toBe("#screens");
  await userEvent.click(screen.getByRole("button", { name: "Start editing" }));
  expect(screen.queryByRole("dialog")).toBeNull();
});

test("a reading has live data, actions, visibility and alarms", async () => {
  await open("reading", { tag: "level" });
  expect(titles()).toEqual([
    "Name and type",
    "Tag and options",
    "Live data",
    "Look",
    "Colour limits",
    "Position and size",
    "Show or hide",
    "Click action",
    "Alarms",
    "Notes",
  ]);
  expect(panel().getByText("High tank level")).toBeTruthy();
});

test("a text has no live data, access or alarms", async () => {
  await open("label");
  expect(titles()).toEqual([
    "Name and type",
    "Tag and options",
    "Look",
    "Position and size",
    "Show or hide",
    "Click action",
    "Notes",
  ]);
});

test("a control has access instead of actions", async () => {
  const { saved } = await open("toggle", { tag: "pump" });
  expect(titles()).toContain("Access");
  expect(titles()).not.toContain("Click action");
  expect(panel().getByText("Good")).toBeTruthy();
  await userEvent.click(panel().getByLabelText("Ask before writing"));
  await userEvent.click(panel().getByLabelText("operator"));
  expect(await saved()).toEqual({ confirm: true, roles: ["engineer", "admin"] });
});

test("the allowed range and the note are saved, and leave no trace when emptied", async () => {
  const { saved } = await open("setpoint", { tag: "target" });
  await userEvent.type(panel().getByLabelText("Lowest allowed value"), "20");
  await userEvent.type(panel().getByLabelText("Note for engineers"), "Mind the pump");
  expect(await saved()).toEqual({ min: 20, note: "Mind the pump" });
  await userEvent.clear(panel().getByLabelText("Lowest allowed value"));
  await userEvent.clear(panel().getByLabelText("Note for engineers"));
  expect(unchanged()).toBe(true);
});

test("visibility follows a tag", async () => {
  const { saved } = await open("reading", { tag: "level" });
  await userEvent.click(panel().getByRole("button", { name: "While off" }));
  await userEvent.selectOptions(panel().getByLabelText("Tag"), "drain");
  expect(await saved()).toEqual({ showWhile: { tag: "drain", on: false } });
  await userEvent.click(panel().getByRole("button", { name: "Always" }));
  expect(unchanged()).toBe(true);
});

test("a click opens a pop-up", async () => {
  const { saved } = await open("reading", { tag: "level" });
  await userEvent.selectOptions(panel().getByLabelText("On click"), "Open a pop-up");
  await userEvent.selectOptions(panel().getByLabelText("Page"), "Second");
  expect(await saved()).toEqual({ click: { action: "dialog", target: "second" } });
});

test("an alarm rule is added for the tag of the widget", async () => {
  const { saveAlarms } = await open("reading", { tag: "flow" });
  expect(panel().getByText(/No alarm rules on/)).toBeTruthy();
  await userEvent.click(panel().getByRole("button", { name: "Add alarm" }));
  const form = within(screen.getByRole("dialog"));
  await userEvent.type(form.getByLabelText("Alarm label"), "Flow high");
  await userEvent.type(form.getByLabelText(/Threshold/), "30");
  await userEvent.click(form.getByRole("button", { name: "Publish rule" }));
  expect(saveAlarms.mock.calls[0][0]).toHaveLength(tankAlarms.length + 1);
  expect(saveAlarms.mock.calls[0][0].at(-1)).toMatchObject({ tag: "flow", label: "Flow high" });
  expect(screen.queryByRole("dialog")).toBeNull();
});
