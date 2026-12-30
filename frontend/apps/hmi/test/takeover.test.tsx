import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, test, vi } from "vitest";
import { demoEndpoint, parseSource } from "@uptimehmi/model/opc.ts";
import type { InterruptedRun } from "@uptimehmi/model/takeover.ts";
import { StandIn } from "../src/features/sequences/StandIn.tsx";
import { TakeoverSettingsCard } from "../src/features/sequences/TakeoverCard.tsx";

const offer: InterruptedRun = { name: "Fill", step: 3, possible: true, note: "", auto: false };
const standIn = (patch: Partial<InterruptedRun> | null, operator = true, ready = false) => {
  const decide = vi.fn().mockResolvedValue(undefined);
  render(
    <StandIn
      pc="Line PC"
      status={{ holding: true, offer: patch && { ...offer, ...patch }, ready }}
      operator={operator}
      decide={decide}
    />,
  );
  return decide;
};
const button = (name: string) => screen.getByRole<HTMLButtonElement>("button", { name });

describe("the server standing in for a client PC", () => {
  test("continues an interrupted sequence only when the operator says so", async () => {
    const decide = standIn({});
    expect(screen.getByText(/stopped while running “Fill”, at step 3/)).toBeTruthy();
    expect(decide).not.toHaveBeenCalled();
    await userEvent.click(button("Continue from step 3"));
    expect(decide).toHaveBeenCalledExactlyOnceWith("continue");
  });

  test("lets the operator give the run up", async () => {
    const decide = standIn({});
    await userEvent.click(button("Give up this run"));
    expect(decide).toHaveBeenCalledExactlyOnceWith("dismiss");
  });

  test("does not offer to continue a sequence that was changed", () => {
    standIn({ possible: false, note: "The sequence was changed." });
    expect(screen.queryByRole("button", { name: /Continue/ })).toBeNull();
    expect(screen.getByText("The sequence was changed.")).toBeTruthy();
  });

  test("leaves the decision to operators", () => {
    standIn({}, false);
    expect(button("Continue from step 3").disabled).toBe(true);
    expect(button("Give up this run").disabled).toBe(true);
  });

  test("says who is in control when nothing was interrupted", () => {
    standIn(null);
    expect(screen.getByText("The server is in control")).toBeTruthy();
    expect(screen.queryByRole("button")).toBeNull();
  });

  test("gives control back only when the operator says so", async () => {
    const decide = standIn(null, true, true);
    expect(screen.getByText(/Line PC is back online/)).toBeTruthy();
    expect(decide).not.toHaveBeenCalled();
    await userEvent.click(button("Give control back"));
    expect(decide).toHaveBeenCalledExactlyOnceWith("return");
  });
});

const mappings = parseSource({
  endpoint: demoEndpoint,
  tags: ["ua_owner", "ua_client", "ua_server", "ua_step", "ua_flow"].map((id) => ({
    id,
    label: id,
    unit: "",
    type: "number" as const,
    node: `ns=2;s=${id}`,
    writable: id !== "ua_owner",
    min: 0,
    max: 60000,
  })),
}).tags;
const saved = {
  owner: "ua_owner",
  clientBeat: "ua_client",
  serverBeat: "ua_server",
  step: "ua_step",
  resume: "ask" as const,
  handBack: "ask" as const,
};

describe("server takeover settings", () => {
  test("are saved once four different tags are chosen", async () => {
    const save = vi.fn().mockResolvedValue(undefined);
    render(<TakeoverSettingsCard saved={undefined} mappings={mappings} save={save} />);
    await userEvent.click(button("Set up server takeover"));
    expect(button("Save takeover").disabled).toBe(true);
    await userEvent.selectOptions(screen.getByLabelText(/Who is in control/), "ua_owner");
    await userEvent.selectOptions(screen.getByLabelText("Client PC heartbeat"), "ua_client");
    await userEvent.selectOptions(screen.getByLabelText("Server heartbeat"), "ua_client");
    await userEvent.selectOptions(screen.getByLabelText("Running step"), "ua_step");
    expect(screen.getByText(/four different tags/)).toBeTruthy();
    await userEvent.selectOptions(screen.getByLabelText("Server heartbeat"), "ua_server");
    await userEvent.click(button("Save takeover"));
    expect(save).toHaveBeenCalledExactlyOnceWith(saved);
  });

  test("warn about continuing by itself", async () => {
    render(<TakeoverSettingsCard saved={saved} mappings={mappings} save={vi.fn()} />);
    expect(screen.queryByText(/without anyone looking/)).toBeNull();
    await userEvent.selectOptions(screen.getByLabelText("An interrupted sequence"), "auto");
    expect(screen.getByText(/without anyone looking/)).toBeTruthy();
  });

  test("can be turned off", async () => {
    const save = vi.fn().mockResolvedValue(undefined);
    render(<TakeoverSettingsCard saved={saved} mappings={mappings} save={save} />);
    await userEvent.click(button("Turn off"));
    expect(save).toHaveBeenCalledExactlyOnceWith(undefined);
  });
});
