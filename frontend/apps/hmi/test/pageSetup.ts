import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { vi } from "vitest";
import { tankAlarms } from "@uptimehmi/model/alarms.ts";
import { emptySource, type Mapping } from "@uptimehmi/model/opc.ts";
import { defaultProgram } from "@uptimehmi/model/program.ts";
import type { Project } from "@uptimehmi/model/protocol.ts";
import { defaultLayout } from "@uptimehmi/model/screens.ts";

export const values = { level: 64.2, pump: true, target: 70, speed: 60, flow: 23.99999999999996 };

export const setpoint: Mapping = {
  id: "ua_set",
  label: "Tank setpoint",
  node: "ns=1;s=Setpoint",
  unit: "°C",
  type: "number",
  min: 20,
  max: 60,
  writable: true,
};
export const plc = { ...emptySource, tags: [setpoint] };
export const project: Project = {
  name: "Hot water",
  layout: defaultLayout,
  program: defaultProgram,
  recipes: [{ name: "Morning", target: 60, speed: 50 }],
  opc: plc,
  alarms: tankAlarms,
  reports: [],
  virtualTags: [],
  scripts: [],
};
export const done = () => vi.fn(() => Promise.resolve());
export const button = (name: string | RegExp) =>
  screen.getByRole<HTMLButtonElement>("button", { name });
export const press = (name: string | RegExp) => userEvent.click(button(name));
