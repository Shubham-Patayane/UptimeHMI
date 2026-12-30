import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, test } from "vitest";
import type { ClientPc, ManagedPlc, ManagedProject } from "@uptimehmi/model/managed.ts";
import { silentPlcs, systemParts } from "../src/features/projects/map/mapParts.ts";
import { MapView } from "../src/features/projects/map/MapView.tsx";
import { SilentPlcs } from "../src/features/projects/map/SilentPlcs.tsx";
import { wirePath } from "../src/features/projects/map/useWires.ts";

const plc = (patch: Partial<ManagedPlc> = {}): ManagedPlc => ({
  kind: "opc",
  name: "Heating PLC",
  address: "opc.tcp://10.0.0.5:4840",
  state: "online",
  tags: 14,
  ...patch,
});
const project = (id: string, patch: Partial<ManagedProject> = {}): ManagedProject => ({
  id,
  name: `Line ${id}`,
  state: "running",
  pages: 2,
  tags: 14,
  panels: 1,
  sequence: false,
  plcs: [plc()],
  ...patch,
});
const pc: ClientPc = { id: "a", name: "Line PC", online: false, seen: 1, projects: [] };

describe("the parts of the system map", () => {
  test("one line leads to each box, in the colour of its state", () => {
    const { panels, projects, plcs, wires } = systemParts(
      [
        project("2", { plcs: [plc({ state: "retrying" })] }),
        project("1", { state: "stopped", panels: 0, plcs: [plc({ state: "off" })] }),
      ],
      [pc],
    );
    expect(panels.map((part) => part.note)).toEqual(["Client PC, no contact", "1 connected"]);
    expect(projects.map((part) => [part.name, part.note])).toEqual([
      ["Line 1", "Stopped"],
      ["Line 2", "2 pages, 1 panel"],
    ]);
    expect(plcs.map((part) => part.note)).toEqual(["Not in use", "Not answering"]);
    expect(wires.map((wire) => wire.tone)).toEqual(["bad", "ok", "off", "ok", "off", "bad"]);
  });

  test("a running project opens its panel and PLC connection, a stopped one the control room", () => {
    const { projects, plcs } = systemParts([project("1"), project("2", { state: "stopped" })], []);
    expect(projects.map((part) => part.href)).toEqual(["/projects/1/#screens", "#control-room"]);
    expect(plcs.map((part) => part.href)).toEqual(["/projects/1/#opc", "#control-room"]);
  });

  test("a PLC of a stopped project is not reported as silent", () => {
    const plcs = [plc({ state: "retrying" }), plc({ name: "Other" })];
    const silent = silentPlcs([project("1", { plcs }), project("2", { state: "stopped", plcs })]);
    expect(silent.map((entry) => entry.project.id)).toEqual(["1"]);
  });

  test("a line runs from the right side of a box to the left side of the next", () => {
    const from = { left: 10, right: 110, top: 20, height: 40 };
    const to = { left: 210, right: 310, top: 120, height: 40 };
    expect(wirePath(from, to, { left: 10, top: 20 })).toBe("M100 20C150 20 150 120 200 120");
  });
});

describe("the system map", () => {
  test("pointing at a project dims the lines of the others", () => {
    const { container } = render(<MapView parts={systemParts([project("1"), project("2")], [])} />);
    const dimmed = () => container.querySelectorAll('.system-map > svg [data-dim="true"]').length;
    expect(container.querySelectorAll(".system-map > svg path")).toHaveLength(5);
    expect(dimmed()).toBe(0);
    fireEvent.focus(screen.getByRole("link", { name: /^Line 1/ }));
    expect(dimmed()).toBe(2);
    fireEvent.blur(screen.getByRole("link", { name: /^Line 1/ }));
    expect(dimmed()).toBe(0);
  });

  test("says when no PLC is connected", () => {
    render(<MapView parts={systemParts([project("1", { plcs: [] })], [])} />);
    expect(screen.getByText("No PLC connected yet")).toBeTruthy();
  });

  test("names silent PLCs with a way to check them, and counts them from three on", () => {
    const silent = (n: number) =>
      Array.from({ length: n }, (_, i) =>
        project(String(i), { plcs: [plc({ name: `PLC ${i}`, state: "retrying" })] }),
      );
    const { rerender } = render(<SilentPlcs projects={silent(1)} />);
    expect(screen.getByRole("alert").textContent).toMatch(/PLC 0 is not answering. Line 0 shows/);
    expect(screen.getByRole("link").getAttribute("href")).toBe("/projects/0/#opc");
    rerender(<SilentPlcs projects={silent(3)} />);
    expect(screen.getByRole("alert").textContent).toMatch(/3 PLCs are not answering/);
    rerender(<SilentPlcs projects={[project("1")]} />);
    expect(screen.queryByRole("alert")).toBeNull();
  });
});
