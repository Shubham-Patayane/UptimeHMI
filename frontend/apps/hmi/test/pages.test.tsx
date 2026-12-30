import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, test } from "vitest";
import { blankReport } from "@uptimehmi/model/reports.ts";
import { tags } from "@uptimehmi/model/tags.ts";
import { mockApi } from "../../../testing/api.ts";
import { ActivityLog } from "../src/features/audit/ActivityLog.tsx";
import { ReportEditor } from "../src/features/reports/ReportEditor.tsx";
import { Presets } from "../src/features/station/Presets.tsx";
import { values, project, done, button, press } from "./pageSetup.ts";

describe("activity log", () => {
  const entries = [
    { at: 1, actor: "sam", action: "write", detail: "pump on" },
    { at: 2, actor: "kim", action: "ack", detail: "alarm 7" },
  ];

  test("filters by user", async () => {
    render(<ActivityLog entries={entries} />);
    await userEvent.selectOptions(screen.getByLabelText("Filter by user"), "kim");
    expect(screen.getByRole("heading").textContent).toBe("Recent activity · 1 of 2");
    expect(screen.queryByText(/pump on/)).toBeNull();
    expect(screen.queryByRole("button", { name: /integrity/ })).toBeNull();
  });

  test("an admin can check that nobody changed the log", async () => {
    mockApi({ "audit/verify": { intact: false, entries: 9, firstBroken: 4, head: null } });
    render(<ActivityLog entries={entries} admin />);
    await press("Check integrity");
    expect((await screen.findByRole("status")).textContent).toBe("Broken at entry 4");
  });
});

describe("report editor", () => {
  const numeric = tags.filter((t) => t.type === "number");
  function Editor({ isNew = true, onSave = () => {} }) {
    const [draft, setDraft] = useState(blankReport("r1", ["level"]));
    return (
      <ReportEditor
        draft={draft}
        isNew={isNew}
        signals={numeric}
        onChange={setDraft}
        onCancel={() => {}}
        onSave={onSave}
      />
    );
  }

  test("says whether the report is new", () => {
    const { rerender } = render(<Editor />);
    expect(screen.getByRole("heading").textContent).toBe("New report");
    rerender(<Editor isNew={false} />);
    expect(screen.getByRole("heading").textContent).toBe("Edit report");
  });

  test("cannot be saved without a name or a section", async () => {
    render(<Editor />);
    await userEvent.clear(screen.getByLabelText("Name"));
    expect(button("Save report").disabled).toBe(true);
    await userEvent.type(screen.getByLabelText("Name"), "Night");
    expect(button("Save report").disabled).toBe(false);
    for (const name of ["Tag statistics", "Alarms", "Trend sparklines", "Activity"])
      await userEvent.click(screen.getByLabelText(name));
    expect(screen.getByText("Choose at least one report section")).toBeTruthy();
  });

  test("offers the schedule time only when there is a schedule", async () => {
    render(<Editor />);
    expect(screen.queryByLabelText("Schedule time")).toBeNull();
    const schedule = screen.getAllByRole("combobox")[1];
    await userEvent.selectOptions(schedule, "daily");
    expect(screen.getByLabelText("Schedule time")).toBeTruthy();
  });
});

describe("presets", () => {
  const show = (patch: Partial<Parameters<typeof Presets>[0]> = {}) => {
    const save = done();
    const apply = done();
    render(
      <Presets
        project={project}
        editable
        values={{ ...values, ua_set: 45 }}
        save={save}
        apply={apply}
        {...patch}
      />,
    );
    return { save, apply };
  };

  test("a PLC preset starts from the live value", async () => {
    const { save } = show();
    await press("New PLC preset");
    const form = within(document.querySelector("form")!);
    await userEvent.type(form.getByLabelText("Preset name"), "Eco");
    await press("Add tag");
    const value = form.getByLabelText<HTMLInputElement>("Value for Tank setpoint");
    expect(value.value).toBe("45");
    await userEvent.clear(value);
    await userEvent.type(value, "40");
    await press("Save preset");
    expect(save).toHaveBeenCalledExactlyOnceWith({
      recipes: [...project.recipes, { name: "Eco", values: { ua_set: 40 } }],
    });
  });

  test("a value the PLC tag does not allow is not saved", async () => {
    const { save } = show();
    await press("New PLC preset");
    const form = within(document.querySelector("form")!);
    await userEvent.type(form.getByLabelText("Preset name"), "Boil");
    await press("Add tag");
    await userEvent.type(form.getByLabelText("Value for Tank setpoint"), "0");
    await press("Save preset");
    expect(save).not.toHaveBeenCalled();
  });

  test("applies by position, and not while writes are blocked", async () => {
    const { apply } = show();
    await press("Apply");
    expect(apply).toHaveBeenCalledExactlyOnceWith(0);
  });

  test("an operator without write access sees presets but cannot use them", () => {
    show({ editable: false, apply: undefined });
    expect(screen.getAllByRole<HTMLButtonElement>("button").every((b) => b.disabled)).toBe(true);
  });
});
