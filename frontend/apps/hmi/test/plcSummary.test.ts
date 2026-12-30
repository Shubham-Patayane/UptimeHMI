import { expect, test } from "vitest";
import type { ManagedPlc } from "@uptimehmi/model/managed.ts";
import { plcSummary, plcTags } from "../src/features/projects/plcSummary.ts";

const plc = (state: ManagedPlc["state"], kind: ManagedPlc["kind"] = "modbus"): ManagedPlc => ({
  kind,
  name: kind,
  address: `${kind} ${state}`,
  state,
  tags: 9,
});

test.each([
  [[], "Connect a PLC", "off"],
  [[plc("online")], "PLC online", "online"],
  [[plc("online"), plc("online", "opc")], "2 PLCs online", "online"],
  [[plc("online"), plc("retrying", "opc")], "1 of 2 PLCs online", "retrying"],
  [[plc("online"), plc("off", "opc")], "1 of 2 PLCs online", "off"],
  [[plc("retrying")], "PLC not answering", "retrying"],
  [[plc("retrying"), plc("off")], "PLCs not answering", "retrying"],
  [[plc("connecting")], "Connecting…", "connecting"],
  [[plc("off")], "PLC not connected", "off"],
] as const)("%j reads %s", (plcs, text, state) => {
  expect(plcSummary([...plcs])).toEqual({ text, state });
});

test("counts Modbus tags as well", () => {
  expect(plcTags({ tags: 0, plcs: [plc("off")] })).toBe(9);
  expect(plcTags({ tags: 22 })).toBe(22);
});
