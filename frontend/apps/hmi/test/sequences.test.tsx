import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, test, vi } from "vitest";
import type { Program, RunState } from "@uptimehmi/model/program.ts";
import { Sequences } from "../src/features/sequences/Sequences.tsx";
import { values, setpoint, done, button, press } from "./pageSetup.ts";

describe("sequences", () => {
  const idle: RunState = {
    status: "idle",
    message: "Ready",
    step: 1,
    elapsed: 0,
    stepElapsed: 0,
    executed: 0,
  };
  const program: Program = {
    name: "Flush",
    steps: [
      { kind: "write", tag: "pump", value: true },
      { kind: "until", tag: "flow", op: ">=", value: 10, timeout: 30 },
      { kind: "repeat", to: 1, times: 2 },
    ],
  };
  const show = (patch: Partial<Parameters<typeof Sequences>[0]> = {}) => {
    const onSave = vi.fn<(program: Program) => Promise<void>>(() => Promise.resolve());
    const props = {
      program,
      run: idle,
      values,
      mappings: [setpoint],
      simulator: true,
      canEdit: true,
      canStart: true,
      canStop: true,
      onSave,
      onStart: done(),
      onStop: done(),
      ...patch,
    };
    const view = render(<Sequences {...props} />);
    return {
      ...props,
      onSave,
      rerender: (next: object) => view.rerender(<Sequences {...props} {...next} />),
    };
  };
  const rows = () => [...document.querySelectorAll(".seq-row")].map((row) => row.textContent);

  test("shows the live reading at display precision", async () => {
    show();
    await userEvent.click(screen.getByRole("button", { name: /Wait until/ }));
    expect(screen.getByText("Live: 24.0 L/min")).toBeTruthy();
  });

  test("cannot start with unsaved changes", async () => {
    const { onSave, onStart } = show();
    await userEvent.type(screen.getByLabelText("Sequence name"), "!");
    expect(button("Start").disabled).toBe(true);
    await press("Save");
    expect(onSave.mock.calls[0][0].name).toBe("Flush!");
    expect(onStart).not.toHaveBeenCalled();
  });

  test("a moved step takes its jump target with it", async () => {
    const { onSave } = show();
    await press("Move down");
    expect(rows()[1]).toContain("Feed pump");
    await press("Save");
    expect(onSave.mock.calls[0][0].steps[2]).toEqual({ kind: "repeat", to: 2, times: 2 });
  });

  test("deleting a jump target must be repaired before saving", async () => {
    show();
    await press("Delete step");
    expect(rows()[1]).toContain("From ?");
    expect(button("Save").disabled).toBe(true);
    await press("Discard");
    expect(rows()).toHaveLength(3);
  });

  test("a sequence saved elsewhere is never overwritten by an old draft", async () => {
    const { rerender } = show();
    await userEvent.type(screen.getByLabelText("Sequence name"), "!");
    rerender({ program: { ...program, name: "Newer" } });
    expect(screen.getByRole("alert").textContent).toMatch(/saved sequence changed/);
    expect(screen.getByLabelText<HTMLInputElement>("Sequence name").value).toBe("Newer");
    expect(button("Save").disabled).toBe(true);
  });

  test("while running only Stop works", async () => {
    const { onStop } = show({ run: { ...idle, status: "running", step: 2 } });
    expect(button("Start").disabled).toBe(true);
    expect(screen.queryByRole("button", { name: "Save" })).toBeNull();
    expect(screen.getByText("Current step 02")).toBeTruthy();
    await press("Stop");
    expect(onStop).toHaveBeenCalledOnce();
  });

  test("an imported file with mistakes is refused", async () => {
    const { onSave } = show();
    const input = document.querySelector<HTMLInputElement>("input[type=file]")!;
    await userEvent.upload(input, new File(["{}"], "x.json", { type: "application/json" }));
    expect((await screen.findByRole("alert")).textContent).toMatch(/^Import failed/);
    expect(onSave).not.toHaveBeenCalled();
  });
});
