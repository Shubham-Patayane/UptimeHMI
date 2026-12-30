import type { ManagedPlc, ManagedProject } from "@uptimehmi/model/managed.ts";

type State = ManagedPlc["state"];

/** The PLCs of a running project in a few words, over OPC UA and Modbus alike. */
export function plcSummary(plcs: ManagedPlc[]): { text: string; state: State } {
  const all = plcs.length;
  if (!all) return { text: "Connect a PLC", state: "off" };
  const count = (state: State) => plcs.filter((plc) => plc.state === state).length;
  const online = count("online");
  if (online === all)
    return { text: all === 1 ? "PLC online" : `${all} PLCs online`, state: "online" };
  const state = count("retrying") ? "retrying" : count("connecting") ? "connecting" : "off";
  if (online) return { text: `${online} of ${all} PLCs online`, state };
  const word = all === 1 ? "PLC" : "PLCs";
  if (state === "retrying") return { text: `${word} not answering`, state };
  return { text: state === "connecting" ? "Connecting…" : `${word} not connected`, state };
}

/** Every PLC tag of a project. `tags` alone counts those over OPC UA. */
export const plcTags = ({ plcs, tags }: Pick<ManagedProject, "plcs" | "tags">) =>
  plcs ? plcs.reduce((sum, plc) => sum + plc.tags, 0) : tags;
