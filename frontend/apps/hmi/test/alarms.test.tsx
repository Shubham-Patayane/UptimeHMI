import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, test, vi } from "vitest";
import { tankAlarms, type AlarmRule } from "@uptimehmi/model/alarms.ts";
import { emptySource } from "@uptimehmi/model/opc.ts";
import type { Alarm } from "@uptimehmi/model/records.ts";
import { AlarmBanner } from "../src/features/alarms/AlarmBanner.tsx";
import { Alarms } from "../src/features/alarms/Alarms.tsx";

const alarm = (patch: Partial<Alarm> = {}): Alarm => ({
  id: 7,
  ruleId: "tank-high",
  tag: "level",
  severity: "warning",
  label: "High tank level",
  raisedAt: 1,
  clearedAt: null,
  clearReason: null,
  ackBy: null,
  ackAt: null,
  ...patch,
});

function show(options: Partial<Parameters<typeof Alarms>[0]> = {}) {
  const save = vi.fn<(rules: AlarmRule[]) => Promise<void>>(() => Promise.resolve());
  const shelve = vi.fn(() => Promise.resolve());
  const acknowledge = vi.fn(() => Promise.resolve());
  const props = {
    rules: tankAlarms,
    events: [],
    values: { level: 50 },
    online: true,
    source: emptySource,
    save,
    shelve,
    acknowledge,
    unshelve: vi.fn(() => Promise.resolve()),
    ...options,
  };
  render(<Alarms {...props} />);
  return { save, shelve, acknowledge, unshelve: props.unshelve };
}
const press = (name: string | RegExp) => userEvent.click(screen.getByRole("button", { name }));
const form = () => within(document.querySelector("form")!);

describe("active alarms", () => {
  test("can be acknowledged", async () => {
    const { acknowledge } = show({ events: [alarm()] });
    await press("Acknowledge High tank level #7");
    expect(acknowledge).toHaveBeenCalledExactlyOnceWith(7);
  });

  test("say who acknowledged them", () => {
    show({ events: [alarm({ ackBy: "sam", ackAt: 2 })] });
    expect(screen.getByText(/Acknowledged by sam/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: /^Acknowledge/ })).toBeNull();
  });

  test("move to the history when they end, with the reason", () => {
    show({ events: [alarm({ clearedAt: 5, clearReason: "normal" })] });
    expect(screen.getByText("No active alarms.")).toBeTruthy();
    expect(screen.getByText(/Returned to normal/)).toBeTruthy();
  });

  test("are never reported as normal while the signal is missing", () => {
    show({ events: [alarm()], values: {} });
    expect(screen.getByText(/Signal data unavailable for 2 enabled rules/)).toBeTruthy();
    expect(screen.getByText(/holding active/)).toBeTruthy();
    expect(screen.getAllByText("Unavailable")).toHaveLength(2);
  });
});

describe("the banner", () => {
  test("puts an unacknowledged critical alarm first", () => {
    render(
      <AlarmBanner
        active={[
          alarm({ label: "Old", ackBy: "sam", ackAt: 1 }),
          alarm({ label: "Warm" }),
          alarm({ label: "Boiling", severity: "critical" }),
        ]}
      />,
    );
    expect(screen.getByRole("alert").textContent).toMatch(/critical · Boiling · Unacknowledged/);
    expect(screen.getByRole("button").textContent).toBe("View active alarms (3)");
  });

  test("is absent when all is well", () => {
    expect(render(<AlarmBanner active={[]} />).container.textContent).toBe("");
  });
});

describe("shelving", () => {
  test("needs a reason, then sends the time and reason", async () => {
    const { shelve } = show();
    await press("Shelve High tank level");
    await press("Shelve");
    expect(shelve).not.toHaveBeenCalled();
    await userEvent.selectOptions(form().getByRole("combobox"), "8 h");
    await userEvent.type(form().getByRole("textbox"), "Sensor swap");
    await press("Shelve");
    expect(shelve).toHaveBeenCalledExactlyOnceWith("tank-high", 480, "Sensor swap");
    expect(document.querySelector("form")).toBeNull();
  });

  test("keeps the form open with the reason when the station refuses", async () => {
    show({ shelve: vi.fn(() => Promise.reject(new Error("Already shelved"))) });
    await press("Shelve High tank level");
    await userEvent.type(form().getByRole("textbox"), "Test");
    await press("Shelve");
    expect(form().getByRole("alert").textContent).toBe("Already shelved");
    expect(form().getByRole<HTMLInputElement>("textbox").value).toBe("Test");
  });

  test("shows who shelved a rule, and ends it", async () => {
    const shelf = { ruleId: "tank-high", by: "sam", at: 1, until: null, reason: "Sensor swap" };
    const { unshelve } = show({ shelves: [shelf] });
    expect(screen.getByText(/Shelved by sam · until unshelved · Sensor swap/)).toBeTruthy();
    await press("Unshelve High tank level");
    expect(unshelve).toHaveBeenCalledExactlyOnceWith("tank-high");
  });
});

describe("rules", () => {
  test("a new rule is added to the others", async () => {
    const { save } = show();
    await press("Add rule");
    await userEvent.type(form().getByLabelText("Alarm label"), "Hot water");
    await userEvent.selectOptions(form().getByLabelText("Signal"), "temperature");
    await userEvent.selectOptions(form().getByLabelText("Severity"), "critical");
    await userEvent.type(form().getByLabelText(/Threshold/), "55");
    await press("Publish rule");
    const [rules] = save.mock.calls[0];
    expect(rules).toHaveLength(3);
    expect(rules[2]).toMatchObject({
      label: "Hot water",
      tag: "temperature",
      severity: "critical",
      kind: "high",
      threshold: 55,
    });
  });

  test("an on/off signal asks for a state instead of a threshold", async () => {
    const { save } = show();
    await press("Add rule");
    await userEvent.type(form().getByLabelText("Alarm label"), "Pump stopped");
    await userEvent.selectOptions(form().getByLabelText("Signal"), "pump");
    expect(form().queryByLabelText(/Threshold/)).toBeNull();
    await userEvent.selectOptions(form().getByLabelText("Raise when"), "Off (false)");
    await press("Publish rule");
    expect(save.mock.calls[0][0][2]).toMatchObject({ kind: "state", state: false });
  });

  test("editing keeps the rule's id and the other rules", async () => {
    const { save } = show();
    await press("Edit High tank level");
    const threshold = form().getByLabelText(/Threshold/);
    await userEvent.clear(threshold);
    await userEvent.type(threshold, "90");
    await press("Publish rule");
    expect(save.mock.calls[0][0]).toEqual([{ ...tankAlarms[0], threshold: 90 }, tankAlarms[1]]);
  });

  test("removing asks first", async () => {
    const ask = vi.spyOn(window, "confirm").mockReturnValue(false);
    const { save } = show();
    await press("Remove High tank level");
    expect(save).not.toHaveBeenCalled();
    ask.mockReturnValue(true);
    await press("Remove High tank level");
    expect(save).toHaveBeenCalledExactlyOnceWith([tankAlarms[1]]);
  });

  test("an account without rights can only look", () => {
    show({ save: undefined, shelve: undefined, acknowledge: undefined, events: [alarm()] });
    expect(screen.queryAllByRole("button")).toHaveLength(0);
  });

  test("nothing can be sent while disconnected", () => {
    show({ online: false, events: [alarm()] });
    for (const button of screen.getAllByRole<HTMLButtonElement>("button", { name: /Shelve|Ack/ }))
      expect(button.disabled).toBe(true);
  });
});
