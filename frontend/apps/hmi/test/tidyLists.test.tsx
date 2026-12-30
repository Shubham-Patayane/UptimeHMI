import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Mapping } from "@uptimehmi/model/opc.ts";
import type { Preset } from "@uptimehmi/model/protocol.ts";
import { matches } from "../src/components/matches.ts";
import { MappedTags } from "../src/features/opc/MappedTags.tsx";
import { presetColumns } from "../src/features/station/presetColumns.ts";
import { PresetTable } from "../src/features/station/PresetTable.tsx";

afterEach(cleanup);

const tag = (id: string, label: string, more: Partial<Mapping> = {}): Mapping => ({
  id,
  label,
  node: `ns=1;s=${label}`,
  type: "number",
  unit: "°C",
  min: 0,
  max: 100,
  writable: true,
  ...more,
});
const tank = tag("ua_tank", "Tank");
const boiler = tag("ua_boiler", "Boiler");
const pump = tag("ua_pump", "Pump on", { type: "boolean", unit: "" });

it("finds every typed word in any of the texts", () => {
  expect(matches("", "Tank")).toBe(true);
  expect(matches("TANK ns=1", "Tank", "ns=1;s=T")).toBe(true);
  expect(matches("tank pump", "Tank")).toBe(false);
});

describe("the mapped tags", () => {
  const show = () => {
    const generate = vi.fn();
    render(
      <MappedTags
        tags={[tank, boiler, pump]}
        values={{ ua_tank: 40, ua_pump: true }}
        full={false}
        source={{ endpoint: "opc.tcp://a:4840", tags: [] }}
        error=""
        edit={vi.fn()}
        remove={vi.fn()}
        generate={generate}
      />,
    );
    return generate;
  };

  it("show a switch as On", () => {
    show();
    expect(screen.getByText("On", { selector: "strong" })).toBeTruthy();
  });

  it("are ticked and cleared only where the search shows them", async () => {
    const generate = show();
    await userEvent.type(screen.getByLabelText("Find a tag"), "tank");
    expect(screen.queryByText("Boiler")).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Clear selection" }));
    await userEvent.click(screen.getByRole("button", { name: /Generate operator page \(2\)/ }));
    expect(generate).toHaveBeenCalledWith([boiler, pump]);
  });
});

describe("the preset table", () => {
  const presets: Preset[] = [
    { name: "Eco", values: { ua_boiler: 45, ua_pump: false } },
    { name: "Boost", values: { ua_boiler: 70, gone: 1 } },
  ];

  it("has one column per setting, in the order of the tags", () => {
    const columns = presetColumns(presets, [tank, boiler, pump]);
    expect(columns.map((column) => column.label)).toEqual(["Boiler", "Pump on", "gone (unmapped)"]);
    expect(columns.map((column) => column.show(presets[0]))).toEqual(["45 °C", "Off", ""]);
  });

  it("has simulator columns only for simulator presets", () => {
    const columns = presetColumns([{ name: "Quiet", target: 68, speed: 44 }], []);
    expect(
      columns.map((column) => `${column.label} ${column.show({ name: "", speed: 44 })}`),
    ).toEqual(["Target ", "Pump 44%"]);
  });

  it("loads the preset of its row", async () => {
    const apply = vi.fn();
    render(<PresetTable editing={false} presets={presets} tags={[boiler, pump]} apply={apply} />);
    const row = screen.getByText("Boost").closest<HTMLElement>(".row-line")!;
    await userEvent.click(within(row).getByRole("button", { name: "Load" }));
    expect(apply).toHaveBeenCalledWith(1);
  });
});
