import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { sourceEndpoints, type Source, type UaStatus } from "@uptimehmi/model/opc.ts";
import { defaultProgram } from "@uptimehmi/model/program.ts";
import { defaultLayout } from "@uptimehmi/model/screens.ts";
import { Opc } from "../src/features/opc/Opc.tsx";
import { UaState } from "../src/features/opc/UaReadings.tsx";
import { mockApi } from "../../../testing/api.ts";

const [first, second, third] = [1, 2, 3].map((n) => `opc.tcp://10.0.0.${n}:4840`);
const tag = { type: "number" as const, unit: "bar", min: 0, max: 10, writable: false };
const source: Source = {
  endpoint: first,
  endpoints: [second],
  tags: [
    { ...tag, id: "ua_a", label: "Boiler", node: "ns=1;s=P" },
    { ...tag, id: "ua_b", label: "Chiller", node: "ns=1;s=P", endpoint: second },
  ],
};
const part = (state: UaStatus["state"], message: string) => ({ state, message, lastRead: null });
const status: UaStatus = {
  state: "online",
  message: "1 of 2 PLCs connected",
  lastRead: 1000,
  faults: { ua_b: "No answer" },
  plcs: { [first]: part("online", "Connected"), [second]: part("retrying", "No answer") },
};

beforeEach(() => vi.stubGlobal("confirm", () => true));
afterEach(cleanup);

function show(held = source) {
  const save = vi.fn().mockResolvedValue(undefined);
  const nodes = { items: [], truncated: false };
  mockApi({
    "opc/endpoints": [first, second, third],
    [`opc/browse?node=ns%3D0%3Bi%3D85&endpoint=${encodeURIComponent(first)}`]: nodes,
    "opc/browse?node=ns%3D0%3Bi%3D85": nodes,
  });
  render(
    <Opc
      source={held}
      layout={defaultLayout}
      program={defaultProgram}
      status={status}
      at={1000}
      online
      values={{ ua_a: 4 }}
      others={[]}
      canDecide
      connect={vi.fn()}
      save={save}
      openPage={vi.fn()}
    />,
  );
  return () => (save.mock.calls[0][0] as { opc: Source }).opc;
}
const row = (text: string) =>
  within(
    screen.getByText(text, { selector: ".plc-rows .mono" }).closest<HTMLElement>(".row-line")!,
  );

test("each PLC shows its own state, and only one without tags can be removed", async () => {
  const saved = show({ ...source, endpoints: [second, third] });
  expect(row("10.0.0.1:4840").getByText("Online")).toBeTruthy();
  expect(row("10.0.0.2:4840").getByText("No answer")).toBeTruthy();
  await userEvent.click(screen.getByRole("button", { name: "Settings of 10.0.0.2:4840" }));
  const remove = (n: number) =>
    screen.getByRole<HTMLButtonElement>("button", {
      name: `Remove 10.0.0.${n}:4840 from this project`,
    });
  expect(remove(2).disabled).toBe(true);
  await userEvent.click(screen.getByRole("button", { name: "Settings of 10.0.0.3:4840" }));
  await userEvent.click(remove(3));
  expect(sourceEndpoints(saved())).toEqual([first, second]);
});

test("another allowed PLC is added", async () => {
  const saved = show();
  await userEvent.click(await screen.findByRole("button", { name: "Add PLC" }));
  await userEvent.click(screen.getByRole("button", { name: "Add to this project" }));
  expect(sourceEndpoints(saved())).toEqual([first, second, third]);
});

test("a new tag belongs to the PLC that was picked", async () => {
  const saved = show();
  await userEvent.selectOptions(screen.getByLabelText("Add tags from"), second);
  await waitFor(() => expect(screen.getByText("Browse nodes").closest(".ua-idle")).toBeTruthy());
  await userEvent.type(screen.getByLabelText("NodeId"), "ns=1;s=Flow");
  await userEvent.type(screen.getByLabelText("Label"), "Flow");
  await userEvent.click(screen.getByRole("button", { name: "Add mapping" }));
  expect(saved().tags.at(-1)).toMatchObject({ label: "Flow", endpoint: second });
  expect(saved().tags[0].endpoint).toBeUndefined();
});

test("the state of several PLCs is counted", () => {
  render(<UaState status={status} at={2000} online />);
  expect(screen.getByText("1 of 2 online")).toBeTruthy();
});
