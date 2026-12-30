import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, test, vi } from "vitest";
import { mockApi } from "../../../testing/api.ts";
import { ServerShell } from "../src/shell/server/ServerShell.tsx";
import { button, press, project, values } from "./pageSetup.ts";

describe("the control room", () => {
  const running = {
    id: "line-1",
    name: "Line one",
    state: "running",
    pages: 1,
    panels: 2,
    tags: 0,
    opc: "off",
    sequence: false,
  };
  const stopped = { ...running, id: "line-2", name: "Line two", state: "stopped", panels: 0 };
  const show = async (
    local = false,
    projects: unknown = [running, stopped],
    answers: Record<string, unknown> = {},
  ) => {
    HTMLDialogElement.prototype.showModal = function () {
      this.open = true;
    };
    location.hash = "control-room";
    const calls = mockApi({ projects, accounts: [], clients: [], ...answers });
    render(
      <ServerShell
        user={{ name: "sam", role: "engineer", local }}
        lang="en"
        expire={() => {}}
        actions={null}
        onSignOut={() => {}}
      />,
    );
    await screen.findByText("Line one");
    return calls;
  };

  const menu = (name: string) => press(`More for ${name}`);
  const item = (name: string) => screen.getByRole<HTMLButtonElement>("menuitem", { name });

  test("says how the projects are and finds one by its name", async () => {
    await show();
    expect(screen.getByText("One project runs normally and one is stopped.")).toBeTruthy();
    await userEvent.type(screen.getByRole("searchbox"), "one");
    expect(screen.queryByText("Line two")).toBeNull();
    await userEvent.type(screen.getByRole("searchbox"), "x");
    expect(screen.getByText("No project has this name.")).toBeTruthy();
  });

  test("opens the panel of a running project and starts a stopped one", async () => {
    const calls = await show(false, (body?: unknown) =>
      body ? { ...stopped, state: "starting" } : [running, stopped],
    );
    expect(screen.getByRole("link", { name: "Open Line one" }).getAttribute("href")).toMatch(
      /\/projects\/line-1\/#screens$/,
    );
    expect(screen.queryByRole("link", { name: "Open Line two" })).toBeNull();
    await press("Start Line two");
    expect(calls.find((c) => c.method === "POST")?.body).toEqual({ action: "start", id: "line-2" });
  });

  test("a project whose PLC is silent comes first, open and with a way to check it", async () => {
    const now = Date.now();
    const plcs = [
      { kind: "opc", name: "Mixer", address: "opc.tcp://mixer", state: "retrying", tags: 3 },
    ];
    const uptime = [
      { from: now - 7_200_000, to: now - 720_000, state: "ok", note: "" },
      { from: now - 720_000, to: now, state: "lost", note: "Mixer" },
    ];
    await show(false, [running, { ...running, id: "line-9", name: "Tank farm", plcs, uptime }]);
    expect(screen.getByText("Tank farm needs you.")).toBeTruthy();
    expect(screen.getByText(/Its PLC has not answered for 12 minutes/)).toBeTruthy();
    expect(screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent)).toEqual([
      "Tank farm",
      "Line one",
    ]);
    expect(screen.getByText("90.0 %")).toBeTruthy();
    expect(screen.getByText("PLC stopped answering")).toBeTruthy();
    const check = screen.getByRole("link", { name: "Check PLC connection" });
    expect(check.getAttribute("href")).toBe("/projects/line-9/#opc");
    await press("Tank farm");
    expect(screen.queryByText("PLC stopped answering")).toBeNull();
    await press("Line one");
    expect(screen.getByText("No changes in the last 24 hours.")).toBeTruthy();
  });

  test("shows the start page of an open project with its values", async () => {
    const snapshot = {
      config: { revision: "r", project },
      feed: { at: Date.now(), values, clients: 1, run: {}, opc: { state: "off", faults: {} } },
      alarms: [],
      history: [],
    };
    await show(false, [running], { snapshot });
    await press("Line one");
    expect(await screen.findByRole("img", { name: "Start page of Line one" })).toBeTruthy();
  });

  test("deleting a project needs delete/<name> typed out", async () => {
    const calls = await show(true, (body?: { action: string }) =>
      body?.action === "delete" ? stopped : [running, stopped],
    );
    await menu("Line one");
    expect(item("Delete (stop it first)").disabled).toBe(true);
    await userEvent.keyboard("{Escape}");
    await menu("Line two");
    await userEvent.click(item("Delete project"));
    const field = screen.getByLabelText(/to confirm/);
    const confirm = () => button("Delete this project") as HTMLButtonElement;
    await userEvent.type(field, "delete/line two");
    expect(confirm().disabled).toBe(true);
    await userEvent.type(field, "{Enter}");
    expect(calls.filter((c) => c.method === "POST")).toHaveLength(0);
    await userEvent.clear(field);
    await userEvent.type(field, "delete/Line two");
    await act(async () => confirm().click());
    expect(calls.find((c) => c.method === "POST")?.body).toEqual({
      action: "delete",
      id: "line-2",
      confirm: "delete/Line two",
    });
    expect(screen.queryByText("Line two")).toBeNull();
    expect(screen.getByText("Line one")).toBeTruthy();
  });

  test("an engineer with an account cannot delete a project", async () => {
    await show();
    await menu("Line two");
    expect(screen.queryByRole("menuitem", { name: /^Delete/ })).toBeNull();
  });

  test("stopping a project asks first", async () => {
    const calls = await show();
    vi.spyOn(window, "confirm").mockReturnValue(false);
    await menu("Line one");
    await userEvent.click(item("Stop project"));
    expect(window.confirm).toHaveBeenCalledOnce();
    expect(calls.filter((c) => c.method === "POST")).toHaveLength(0);
  });
});
