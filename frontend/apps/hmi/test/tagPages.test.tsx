import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, test, vi } from "vitest";
import { tags } from "@uptimehmi/model/tags.ts";
import type { VirtualTag } from "@uptimehmi/model/virtual.ts";
import { LogFields } from "../src/features/datalog/LogFields.tsx";
import type { LogSettings } from "../src/features/datalog/logging.ts";
import { MappingForm } from "../src/features/opc/MappingForm.tsx";
import { TagMonitor } from "../src/features/tags/TagMonitor.tsx";
import { VirtualTags } from "../src/features/virtual/VirtualTags.tsx";
import { values, setpoint, plc, done, button, press } from "./pageSetup.ts";

describe("tag monitor", () => {
  const show = (patch: Partial<Parameters<typeof TagMonitor>[0]> = {}) => {
    const write = done();
    render(
      <TagMonitor
        source={plc}
        at={0}
        online
        values={{ ...values, ua_set: 45 }}
        write={write}
        canEdit
        {...patch}
      />,
    );
    return write;
  };

  test("shows tidy numbers, with every digit on pointing", () => {
    show();
    expect(screen.getByTitle("23.99999999999996").textContent).toBe("24.0 L/min");
  });

  test("puts the details of a tag in columns", () => {
    show();
    const table = within(screen.getByRole("table", { name: "Simulator" }));
    expect(table.getAllByRole("columnheader").map((head) => head.textContent)).toEqual([
      "Tag",
      "Value",
      "Address",
      "Type",
      "Control",
    ]);
    const cells = within(table.getByRole("row", { name: /^Inlet flow/ })).getAllByRole("cell");
    expect(cells.slice(2).map((cell) => cell.textContent)).toEqual(["flow", "number", "Read only"]);
  });

  test("writes a simulator switch and a PLC number", async () => {
    const write = show();
    await userEvent.click(screen.getByRole("switch", { name: "Feed pump" }));
    expect(write).toHaveBeenLastCalledWith("pump", false);
    await userEvent.type(screen.getByLabelText("New Tank setpoint"), "50{Enter}");
    expect(write).toHaveBeenLastCalledWith("ua_set", 50);
  });

  test("a PLC held by another PC is locked, and says why", () => {
    show({ plcLock: "Line PC runs the sequence" });
    expect(screen.getByLabelText<HTMLInputElement>("New Tank setpoint").disabled).toBe(true);
    expect(screen.getByTitle("Line PC runs the sequence")).toBeTruthy();
    expect(screen.getByRole<HTMLButtonElement>("switch", { name: "Feed pump" }).disabled).toBe(
      false,
    );
  });

  test.each([
    [{ status: "BadSensorFailure", sourceAt: 1, good: false, stale: false }, "BadSensorFailure"],
    [{ status: "Good", sourceAt: 1, good: true, stale: true }, "Stale"],
  ])("a bad reading is named, never shown as a value", (mark, text) => {
    show({ quality: { ua_set: mark } });
    expect(screen.getByText(text)).toBeTruthy();
    expect(screen.queryByText(/45/)).toBeNull();
  });
});

describe("OPC UA mapping form", () => {
  test("adds a read-only variable by default", async () => {
    const submit = done();
    render(<MappingForm submit={submit} clear={() => {}} />);
    await userEvent.type(screen.getByLabelText("NodeId"), "ns=1;s=Flow");
    await userEvent.type(screen.getByLabelText("Label"), "Flow");
    await press("Add mapping");
    expect(submit).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ node: "ns=1;s=Flow", label: "Flow", writable: false, max: 100 }),
    );
  });

  test("editing keeps the id, and limits who may write", async () => {
    const submit = done();
    render(<MappingForm selected={setpoint} submit={submit} clear={() => {}} />);
    await userEvent.click(screen.getByLabelText("operator"));
    await press("Save mapping");
    expect(submit).toHaveBeenCalledExactlyOnceWith({
      ...setpoint,
      writeRoles: ["engineer", "admin"],
    });
  });

  test("shows why the station refused it", async () => {
    const submit = vi.fn(() => Promise.reject(new Error("Unknown node")));
    render(<MappingForm selected={setpoint} submit={submit} clear={() => {}} />);
    await press("Save mapping");
    expect(screen.getByRole("alert").textContent).toBe("Unknown node");
  });
});

describe("virtual tags", () => {
  const power: VirtualTag = {
    id: "calc_power",
    label: "Power",
    unit: "kW",
    type: "number",
    min: 0,
    max: 100,
    expression: "flow * 2",
  };
  const show = (list: VirtualTag[] = []) => {
    const save = done();
    render(<VirtualTags list={list} signals={tags} values={values} editable save={save} />);
    return save;
  };

  test("previews the formula with live values before publishing", async () => {
    const save = show();
    await press("Add tag");
    expect(button("Publish").disabled).toBe(true);
    await userEvent.type(screen.getByLabelText("Expression"), "level + 1");
    expect(screen.getByRole("status").textContent).toBe("Live preview · 65.2");
    await press("Publish");
    expect(save).toHaveBeenCalledExactlyOnceWith([
      expect.objectContaining({ id: "calc_1", expression: "level + 1" }),
    ]);
  });

  test("a formula with a mistake cannot be published", async () => {
    show();
    await press("Add tag");
    await userEvent.type(screen.getByLabelText("Expression"), "nothing_here + 1");
    expect(screen.getByRole("status").querySelector(".danger")).not.toBeNull();
    expect(button("Publish").disabled).toBe(true);
  });

  test("an unavailable result is said, not shown as 0", () => {
    show([power]);
    expect(screen.getByText("Unavailable")).toBeTruthy();
  });
});

test("data logging names the source of each signal", async () => {
  const draft: LogSettings = {
    enabled: false,
    tags: ["level"],
    rate: 1,
    formats: ["sqlite"],
    rotation: 60,
    directory: "",
    sync: false,
    source: "server",
  };
  const edit = vi.fn();
  const signals = ["level", "ua_set", "mb_1", "calc_1"].map((id) => ({ ...tags[0], id }));
  render(<LogFields draft={draft} edit={edit} signals={signals} opcIds={["ua_set", "mb_1"]} />);
  const badges = [...document.querySelectorAll(".badge")].map((b) => b.textContent);
  expect(badges).toEqual(["SIMULATOR", "OPC UA", "MODBUS", "CALC"]);
  await press("All");
  expect(edit).toHaveBeenLastCalledWith({ tags: signals.map((s) => s.id) });
  expect(screen.getByLabelText<HTMLSelectElement>(/New CSV file/).disabled).toBe(true);
});
