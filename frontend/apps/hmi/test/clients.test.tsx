import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, test, vi } from "vitest";
import type { ClientJob, ClientPc } from "@uptimehmi/model/managed.ts";
import { mockApi } from "../../../testing/api.ts";
import { ClientsPanel } from "../src/features/projects/ClientsPanel.tsx";
import { useClients } from "../src/features/projects/useClients.ts";

const expire = vi.fn();
const Panel = () => <ClientsPanel {...useClients(expire)} />;

const job = (patch: Partial<ClientJob> = {}): ClientJob => ({
  id: "line",
  name: "Line 1",
  running: true,
  logging: { enabled: true, state: "logging", cover: null },
  sequences: { run: "running", last: "running", takeover: null },
  ...patch,
});
const pc = (patch: Partial<ClientPc> = {}): ClientPc => ({
  id: "pc-1",
  name: "Line PC",
  online: true,
  seen: 1,
  projects: [job()],
  ...patch,
});
const covered = pc({
  online: false,
  projects: [
    job({
      logging: {
        enabled: true,
        state: "unknown",
        cover: { since: 1, rows: 12, state: "logging", error: null },
      },
      sequences: { run: "unknown", last: "running", takeover: null },
    }),
  ],
});
const row = async (name: string) =>
  within((await screen.findByText(name)).closest("tr") as HTMLTableRowElement);

describe("client PCs", () => {
  test("stay out of sight while the server has none", async () => {
    const calls = mockApi({ clients: [] });
    const { container } = render(<Panel />);
    await waitFor(() => expect(calls).toHaveLength(1));
    expect(container.innerHTML).toBe("");
  });

  test("show what a connected PC does", async () => {
    mockApi({ clients: [pc()] });
    render(<Panel />);
    const line = await row("Line PC");
    expect(line.getByText("Connected")).toBeTruthy();
    expect(line.getByText("On the PC")).toBeTruthy();
    expect(line.getByText("Running on the PC")).toBeTruthy();
    expect(line.queryByRole("button")).toBeNull();
  });

  test("show that the server logs for a lost PC, and that writes are blocked", async () => {
    mockApi({ clients: [covered] });
    render(<Panel />);
    const line = await row("Line PC");
    expect(line.getByText("Lost · server covers")).toBeTruthy();
    expect(line.getByText("Server logs in its place · 12 rows")).toBeTruthy();
    expect(line.getByText(/manual PLC writes are blocked/)).toBeTruthy();
  });

  test("show that the server is in control, and waits for a decision", async () => {
    const offer = { name: "Fill", step: 3, possible: true, note: "", auto: false };
    const sequences = {
      run: "unknown" as const,
      last: "running",
      takeover: { holding: true, offer, ready: false },
    };
    mockApi({ clients: [pc({ online: false, projects: [job({ sequences })] })] });
    render(<Panel />);
    const line = await row("Line PC");
    expect(line.getByText("Server in control · waits for a decision")).toBeTruthy();
    expect(line.queryByText(/writes are blocked/)).toBeNull();
  });

  test("can be given up after a question", async () => {
    const calls = mockApi({ clients: [covered], "clients/forget": [] });
    const ask = vi.spyOn(window, "confirm").mockReturnValueOnce(false).mockReturnValueOnce(true);
    render(<Panel />);
    const stop = await screen.findByRole("button", { name: "Stop covering Line PC in Line 1" });
    await userEvent.click(stop);
    expect(calls.filter((call) => call.path === "clients/forget")).toHaveLength(0);
    await userEvent.click(stop);
    expect(calls.at(-1)?.body).toEqual({ project: "line", client: "pc-1" });
    await waitFor(() => expect(screen.queryByText("Client PCs")).toBeNull());
    ask.mockRestore();
  });
});
