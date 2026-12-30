import type { ComponentProps } from "react";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test, vi } from "vitest";
import type { HostStatus, LocalHost } from "../src/features/sequences/hosts.ts";
import { MainPc } from "../src/features/sequences/MainPc.tsx";

type Host = ComponentProps<typeof MainPc>["host"];

const status = (patch: Partial<HostStatus> = {}) =>
  ({
    host: "server",
    pending: null,
    online: true,
    lastSeen: 1,
    clients: [],
    ...patch,
  }) as HostStatus;
const here = (patch: Partial<LocalHost> = {}) =>
  ({
    client: "pc-1",
    name: "Line PC",
    assigned: false,
    journalPending: 0,
    opc: { state: "online" },
    server: { state: "online" },
    ...patch,
  }) as LocalHost;
const host = (patch: Partial<Host>) =>
  ({ serverError: "", localError: "", onThisPc: false, ...patch }) as Host;

const become = { name: "Make this PC the main PC (Line PC)" };

test("one button makes this PC the main PC", async () => {
  const runHere = vi.fn().mockResolvedValue(undefined);
  render(<MainPc canEdit host={host({ status: status(), here: here(), runHere })} />);
  await userEvent.click(screen.getByRole("button", become));
  expect(runHere).toHaveBeenCalledOnce();
  expect(await screen.findByText("Line PC is now the main PC.")).toBeTruthy();
});

test("a window without the client app says where to set it up", () => {
  render(<MainPc canEdit host={host({ status: status() })} />);
  expect(screen.getByText(/open this project in the UptimeHMI client app/)).toBeTruthy();
  expect(screen.queryByRole("button")).toBeNull();
});

test("the main PC shows its state and offers only to change it", async () => {
  const assign = vi.fn().mockRejectedValue(new Error("No access"));
  const clients = [{ id: "pc-1", name: "Line PC", online: true }];
  const main = here({ assigned: true, stationProblem: "PLC refused" });
  render(
    <MainPc
      canEdit
      host={host({ status: status({ host: "pc-1", clients }), here: main, assign })}
    />,
  );
  expect(screen.getByText(/not ready · PLC refused/)).toBeTruthy();
  expect(screen.queryByRole("button", become)).toBeNull();
  await userEvent.selectOptions(screen.getByLabelText("Main PC", { selector: "select" }), "server");
  await userEvent.click(screen.getByRole("button", { name: "Change" }));
  expect(assign).toHaveBeenCalledWith("server");
  expect(await screen.findByText("No access")).toBeTruthy();
});

test("an operator only sees where the project runs", () => {
  render(<MainPc canEdit={false} host={host({ status: status(), here: here() })} />);
  expect(screen.getByText(/This server/)).toBeTruthy();
  expect(screen.queryByRole("button")).toBeNull();
});
