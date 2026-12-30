import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, test, vi } from "vitest";
import { parseModbus, type ModbusSource } from "@uptimehmi/model/modbus.ts";
import { emptySource, tagLimit, type FoundItem, type Source } from "@uptimehmi/model/opc.ts";
import type { ModbusStatus } from "@uptimehmi/model/protocol.ts";
import { defaultProgram } from "@uptimehmi/model/program.ts";
import { defaultLayout, type Layout } from "@uptimehmi/model/screens.ts";
import { mockApi, Refused } from "../../../testing/api.ts";
import { changeModbus, mappingsFor } from "../src/features/opc/opcProject.ts";
import { withTank } from "../src/features/opc/ModbusDevices.tsx";
import { PlcConnection } from "../src/features/opc/PlcConnection.tsx";

const level = {
  id: "mb_level",
  label: "Tank level",
  type: "number",
  unit: "%",
  min: 0,
  max: 100,
  table: "holding",
  address: 4,
  writable: true,
};
const device = parseModbus({ host: "10.0.0.5", port: 502, unit: 3, tags: [level] });
const off = { state: "off" as const, message: "Disconnected", lastRead: null, faults: {} };
const two = parseModbus({
  devices: [
    ...device.devices,
    { id: "drive", name: "Drive", host: "10.0.0.6", port: 502, unit: 1 },
  ],
  tags: [...device.tags, { ...level, id: "mb_speed", label: "Speed", device: "drive" }],
});
const online = { ...off, state: "online" as const, message: "Connected" };
const button = (name: string | RegExp) => screen.getByRole<HTMLButtonElement>("button", { name });
const press = (name: string | RegExp) => userEvent.click(button(name));
const fill = async (label: string | RegExp, text: string) => {
  const field = screen.getByLabelText(label);
  await userEvent.clear(field);
  await userEvent.type(field, text);
};

type Extra = Partial<Parameters<typeof PlcConnection>[0]>;
function show(modbus?: ModbusSource, status?: ModbusStatus, extra?: Extra) {
  const save = vi.fn().mockResolvedValue(undefined);
  render(
    <PlcConnection
      source={emptySource}
      layout={defaultLayout}
      program={defaultProgram}
      status={off}
      modbus={modbus}
      modbusStatus={modbus && (status ?? { ...online, devices: { device1: online } })}
      at={1}
      online
      values={{ mb_level: 42 }}
      quality={{}}
      calc={[]}
      canDecide
      connect={vi.fn()}
      save={save}
      openPage={vi.fn()}
      {...extra}
    />,
  );
  return save;
}

describe("choosing how to reach the PLC", () => {
  test("starts with OPC UA and switches to Modbus", async () => {
    mockApi({ "opc/endpoints": [] });
    const save = show();
    expect(screen.getByLabelText("OPC UA configuration")).toBeTruthy();
    await userEvent.selectOptions(screen.getByLabelText("Connection"), "modbus");
    expect(screen.queryByLabelText("OPC UA configuration")).toBeNull();
    await fill("Device address", "192.168.0.10");
    await press("Save device");
    const { modbus } = save.mock.calls[0][0] as { modbus: ModbusSource };
    expect(modbus.tags).toEqual([]);
    expect(modbus.devices).toHaveLength(1);
    expect(modbus.devices[0]).toMatchObject({
      name: "Modbus device",
      host: "192.168.0.10",
      port: 502,
      unit: 1,
      wordOrder: "high",
    });
  });

  test("opens on Modbus when the project uses only that", () => {
    show(device);
    expect(screen.getByRole("option", { name: "Modbus TCP (1 tag, connected)" })).toBeTruthy();
    expect(screen.getByTitle("42").textContent).toBe("42 %");
    expect(screen.getByText(/holding 4/).textContent).toContain("40005");
  });
});

describe("a Modbus device", () => {
  test("can be tested before it is saved, and says what is wrong", async () => {
    let works = false;
    const calls = mockApi({
      "modbus/probe": () => {
        if (!works) throw new Refused(400, "No answer from 10.0.0.6:502");
        return { values: {}, faults: {} };
      },
    });
    show(device);
    await press("Edit device Modbus device");
    await fill("Device address", "10.0.0.6");
    await press("Test connection");
    expect((await screen.findByRole("alert")).textContent).toBe("No answer from 10.0.0.6:502");
    works = true;
    await press("Test connection");
    expect(await screen.findByText("The device answers.")).toBeTruthy();
    expect(calls[1].body).toMatchObject({ devices: [{ host: "10.0.0.6", unit: 3 }], tags: [] });
  });

  test("gets a scaled 32-bit tag, read once before it is added", async () => {
    const calls = mockApi({
      "modbus/probe": (source: ModbusSource) => ({
        values: { [source.tags[0].id]: 21.4 },
        faults: {},
      }),
    });
    const save = show(device);
    await fill("Label", "Temperature");
    await fill("Address", "10");
    expect(screen.getByText("40011")).toBeTruthy();
    await userEvent.selectOptions(screen.getByLabelText("Number format"), "float32");
    await fill("Multiply by", "0.1");
    await fill("Unit", "°C");
    await press("Read once");
    expect(await screen.findByText("The device holds 21.4 °C")).toBeTruthy();
    expect(save).not.toHaveBeenCalled();
    await press("Add tag");
    await waitFor(() => expect(save).toHaveBeenCalledOnce());
    const { modbus } = save.mock.calls[0][0] as { modbus: ModbusSource };
    expect(modbus.tags).toHaveLength(2);
    expect(modbus.tags[1]).toMatchObject({
      label: "Temperature",
      address: 10,
      format: "float32",
      scale: 0.1,
      unit: "°C",
      writable: false,
    });
    expect(calls).toHaveLength(1);
  });

  test("offers writing only where the device allows it", async () => {
    show(device);
    expect(screen.getByLabelText(/Allow writes from HMI/)).toBeTruthy();
    await userEvent.selectOptions(screen.getByLabelText("Where the device keeps it"), "input");
    expect(screen.queryByLabelText(/Allow writes from HMI/)).toBeNull();
    await userEvent.selectOptions(screen.getByLabelText("Type"), "boolean");
    expect(screen.getByLabelText(/Allow writes from HMI/)).toBeTruthy();
    expect(screen.queryByLabelText(/Bit/)).toBeNull();
    await userEvent.selectOptions(screen.getByLabelText("Where the device keeps it"), "holding");
    expect(screen.getByLabelText(/Bit/)).toBeTruthy();
  });

  test("keeps screens in step when a tag moves, and protects tags in use", () => {
    const page = structuredClone(defaultLayout.pages[0]);
    page.widgets = [{ ...page.widgets[0], kind: "gauge", tag: "mb_level" }] as typeof page.widgets;
    const layout: Layout = { ...defaultLayout, pages: [page] };
    const change = (next: Partial<ModbusSource>) =>
      changeModbus(layout, device, { ...device, ...next }, defaultProgram);
    const moved = change({ tags: [{ ...device.tags[0], address: 5 }] });
    expect(moved.modbus.tags[0]).toMatchObject({ id: "mb_level", address: 5 });
    expect(
      change({ devices: [{ ...device.devices[0], host: "10.0.0.9" }] }).modbus.tags[0].id,
    ).toBe("mb_level");
    expect(() => change({ tags: [] })).toThrow(/Tank level.*is used on/);
  });
});

describe("finding all variables of a PLC", () => {
  const found: FoundItem[] = [
    {
      label: "Level",
      path: "Boiler",
      node: "ns=2;i=1",
      type: "number",
      min: 2,
      max: 8,
      unit: "bar",
    },
    { label: "Running", path: "Boiler", node: "ns=2;i=2", type: "boolean" },
    { label: "Level", path: "Line / Tank", node: "ns=2;i=3", type: "number" },
  ];
  function open(source: Source = emptySource, answer: unknown = null) {
    mockApi({
      "opc/endpoints": [],
      "opc/browse?node=ns%3D0%3Bi%3D85": { items: [], truncated: false },
      "opc/variables?node=ns%3D0%3Bi%3D85": answer ?? {
        items: found,
        skipped: 4,
        truncated: false,
      },
    });
    return show(undefined, undefined, { source, status: online });
  }
  const list = () => within(screen.getByLabelText("Found variables"));

  test("adds the ticked ones as read-only tags with the PLC's range and unit", async () => {
    const save = open();
    await waitFor(() => expect(button("Find all").disabled).toBe(false));
    await press("Find all");
    await press(/^Select all 3/);
    expect(screen.getByText(/4 left out/)).toBeTruthy();
    await press("Add 3 tags");
    const { tags } = save.mock.calls[0][0].opc as Source;
    expect(tags.map((t) => [t.label, t.min, t.max, t.unit, t.writable])).toEqual([
      ["Level", 2, 8, "bar", false],
      ["Running", 0, 1, "", false],
      ["Tank Level", 0, 100, "", false],
    ]);
    await waitFor(() => expect(screen.queryByLabelText("Found variables")).toBeNull());
  });

  test("searches the list, and leaves out what is mapped already", async () => {
    const save = open({ ...emptySource, tags: mappingsFor([found[0]], []) });
    await waitFor(() => expect(button("Find all").disabled).toBe(false));
    await press("Find all");
    const known = list().getByRole<HTMLInputElement>("checkbox", { name: /^Level ?Boiler/ });
    expect(known.disabled && known.checked).toBe(true);
    await fill("Search variables", "tank level");
    expect(list().getAllByRole("checkbox")).toHaveLength(1);
    await press(/^Select all 1/);
    await press("Add 1 tag");
    expect((save.mock.calls[0][0].opc as Source).tags).toHaveLength(2);
  });

  test("does not add more tags than a project holds", async () => {
    const many = Array.from({ length: tagLimit + 1 }, (_, i) => ({
      ...found[1],
      label: `T${i}`,
      node: `ns=2;i=${i}`,
    }));
    open(emptySource, { items: many, skipped: 0, truncated: false });
    await waitFor(() => expect(button("Find all").disabled).toBe(false));
    await press("Find all");
    await press(/^Select all/);
    expect(button(/^Add 257/).disabled).toBe(true);
    expect(screen.getByText(/You can add 256 more/)).toBeTruthy();
  });

  test("shows why the search failed", async () => {
    open(emptySource, () => {
      throw new Refused(400, "Could not search this folder.");
    });
    await waitFor(() => expect(button("Find all").disabled).toBe(false));
    await press("Find all");
    expect((await screen.findByRole("alert")).textContent).toContain("Could not search");
    await press("Back to folders");
    expect(button("Find all")).toBeTruthy();
  });

  test("gives every tag its own name of a length that fits", () => {
    const long = { ...found[0], label: "x".repeat(90), path: "" };
    const labels = mappingsFor([long, { ...long, node: "ns=2;i=9" }], []).map((t) => t.label);
    expect(new Set(labels).size).toBe(2);
    expect(Math.max(...labels.map((l) => l.length))).toBeLessThanOrEqual(48);
  });
});

describe("several Modbus devices", () => {
  const saved = (save: ReturnType<typeof show>) =>
    (save.mock.calls[0][0] as { modbus: ModbusSource }).modbus;

  test("show which one does not answer", () => {
    const lost = { ...off, state: "retrying" as const, message: "No answer from 10.0.0.6:502" };
    show(two, { ...online, devices: { device1: online, drive: lost } });
    expect(screen.getByText("No answer from 10.0.0.6:502")).toBeTruthy();
    expect(screen.getByText("No connection")).toBeTruthy();
    expect(screen.getByText(/^Drive: holding 4/)).toBeTruthy();
  });

  test("are added next to the first, under a name of their own", async () => {
    const save = show(device);
    await press("Add device");
    expect(screen.getByLabelText<HTMLInputElement>("Device name").value).toBe("Modbus device 2");
    await fill("Device name", "Energy meter");
    await fill("Device address", "10.0.0.7");
    await press("Save device");
    expect(saved(save).devices.map((item) => item.name)).toEqual(["Modbus device", "Energy meter"]);
    expect(saved(save).tags).toEqual(device.tags);
  });

  test("each get their own tags, and only the chosen one is read", async () => {
    const calls = mockApi({
      "modbus/probe": (source: ModbusSource) => ({
        values: { [source.tags[0].id]: 7 },
        faults: {},
      }),
    });
    const save = show(two);
    await userEvent.selectOptions(screen.getByLabelText("Device"), "drive");
    await fill("Label", "Current");
    await press("Read once");
    expect(await screen.findByText("The device holds 7")).toBeTruthy();
    expect(calls[0].body).toMatchObject({ devices: [{ id: "drive" }] });
    await press("Add tag");
    await waitFor(() => expect(save).toHaveBeenCalledOnce());
    expect(saved(save).tags.at(-1)).toMatchObject({ label: "Current", device: "drive" });
  });

  test("are removed together with their tags", async () => {
    const save = show(two);
    const ask = vi.spyOn(window, "confirm").mockReturnValueOnce(false).mockReturnValueOnce(true);
    await press("Remove device Drive");
    expect(save).not.toHaveBeenCalled();
    await press("Remove device Drive");
    await waitFor(() => expect(save).toHaveBeenCalledOnce());
    expect(saved(save)).toEqual(device);
    expect(ask).toHaveBeenCalledTimes(2);
  });

  test("the simulated tank can be added twice", () => {
    const once = withTank({ devices: [], tags: [] }, device);
    const twice = parseModbus(withTank(once, device));
    expect(twice.devices.map((item) => item.name)).toEqual(["Modbus device", "Modbus device 2"]);
    expect(new Set(twice.tags.map((tag) => tag.id)).size).toBe(2);
  });
});
