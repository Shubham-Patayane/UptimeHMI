import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { EventScript } from "@uptimehmi/model/virtual.ts";
import { expect, test, vi } from "vitest";
import { ScriptRow } from "../src/features/virtual/ScriptRow.tsx";

const script: EventScript = {
  id: "s1",
  name: "Boost",
  enabled: false,
  trigger: { kind: "schedule", time: "02:00" },
  condition: "level > 10",
  actions: [{ kind: "log", message: "Started" }],
};

test("a script says what starts it, and an admin can enable and run it", async () => {
  const onArm = vi.fn();
  const onRun = vi.fn();
  render(<ScriptRow script={script} waiting={false} busy={false} onArm={onArm} onRun={onRun} />);
  expect(screen.getByText("Daily at 02:00")).toBeTruthy();
  expect(screen.getByText("Only when level > 10")).toBeTruthy();
  await userEvent.click(screen.getByRole("checkbox", { name: "Enable Boost" }));
  expect(onArm).toHaveBeenCalledExactlyOnceWith(true);
  await userEvent.click(screen.getByRole("button", { name: "Run now" }));
  expect(onRun).toHaveBeenCalledOnce();
});

test("others see the state without a way to change it", () => {
  render(<ScriptRow script={script} waiting={false} busy={false} />);
  expect(screen.getByText("Disabled")).toBeTruthy();
  expect(screen.queryByRole("checkbox")).toBeNull();
  expect(screen.queryByRole("button")).toBeNull();
});
