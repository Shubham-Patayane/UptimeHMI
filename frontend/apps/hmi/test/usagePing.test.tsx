import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, test, vi } from "vitest";
import { mockApi } from "../../../testing/api.ts";
import { UsagePing } from "../src/features/projects/UsagePing.tsx";

const next = { id: "ab12", version: "1.2.3", days: [{ day: "2026-12-31", minutes: 61 }] };
const on = { enabled: true, available: true, sentAt: null, next };
const off = { enabled: false, available: true, sentAt: null, next: null };
const show = () => render(<UsagePing title="Usage ping" text="" expire={vi.fn()} />);

describe("the usage ping page", () => {
  test("shows word for word what is sent, and turns it off", async () => {
    const calls = mockApi({
      "usage-ping": (body: { enabled: boolean } | undefined) => (body ? off : on),
    });
    show();
    const shown = await screen.findByRole("region", { name: "Next ping" });
    expect(JSON.parse(shown.textContent)).toEqual(next);
    await userEvent.click(screen.getByRole("button", { name: "Turn off" }));
    expect(await screen.findByText("The usage ping is off")).toBeTruthy();
    expect(calls.at(-1)).toMatchObject({ method: "POST", body: { enabled: false } });
    expect(screen.queryByRole("region", { name: "Next ping" })).toBeNull();
    expect(screen.getByRole("button", { name: "Turn on" })).toBeTruthy();
  });

  test("offers no switch when a setting of the server keeps it off", async () => {
    mockApi({ "usage-ping": { ...off, available: false } });
    show();
    expect(await screen.findByText(/UPTIME_HMI_USAGE_PING=0/)).toBeTruthy();
    expect(screen.queryByRole("button")).toBeNull();
  });
});
