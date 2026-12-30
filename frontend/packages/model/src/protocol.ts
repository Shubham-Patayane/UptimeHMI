import type { AlarmRule, ShelveMinutes } from "./alarms.ts";
import type { Layout } from "./screens.ts";
import type { Program, RunState } from "./program.ts";
import type { Qualities, Value, Values } from "./tags.ts";
import type { Alarm, Entry, Sample, Shelf } from "./records.ts";
import type { ModbusSource } from "./modbus.ts";
import type { Source, UaStatus } from "./opc.ts";
import type { ReportDef } from "./reports.ts";
import type { Share, SharedTag } from "./sharedTags.ts";
import type { TakeoverAction, TakeoverSettings, TakeoverStatus } from "./takeover.ts";
import type { AppTheme } from "./themes.ts";
import type { EventScript, VirtualTag } from "./virtual.ts";

export type Role = "viewer" | "operator" | "engineer" | "admin";
export type User = {
  name: string;
  role: Role;
  local: boolean;
  projects?: string[];
  /** Only on a client PC's own screens, which it shows while the server is off. */
  thisPc?: true;
};
export type Account = { name: string; role: Role; projects: string[] | null };
/** Admins hold every engineer permission on top of user management. */
export const canEngineer = (role: Role) => role === "engineer" || role === "admin";
/** `target` and `speed` set the simulator and come as a pair; `values` holds writable OPC UA tag values and is left
 * out while empty. A preset has at least one of the two. */
export type Preset = { name: string; target?: number; speed?: number; values?: Values };
export type Project = {
  name: string;
  layout: Layout;
  program: Program;
  /** The presets. Saved as `recipes`, their name in projects made before. */
  recipes: Preset[];
  opc: Source;
  /** Optional Modbus TCP devices. Omitted on projects that only use OPC UA or the simulator. */
  modbus?: ModbusSource;
  /** Tags taken from other projects of this server. Omitted while there are none. */
  sharedTags?: SharedTag[];
  /** Tags other projects may use. Omitted while there are none. */
  shares?: Share[];
  alarms: AlarmRule[];
  reports: ReportDef[];
  virtualTags: VirtualTag[];
  scripts: EventScript[];
  /** Lets the server stand in for the client PC that runs the sequences. Omitted while off. */
  takeover?: TakeoverSettings;
  /** App themes made on the Project page. Omitted while there are none. */
  themes?: AppTheme[];
};
/** Online while any device answers; `devices` tells apart those that have tags. */
export type ModbusStatus = UaStatus & { devices?: Record<string, UaStatus> };
export type Config = { revision: string; project: Project };
/** `plcLock` is why manual PLC writes are refused while a client PC hosts the sequences, "" when allowed.
 * `quality` is additive: panels that only read `values` keep working. */
export type Feed = {
  at: number;
  values: Values;
  clients: number;
  run: RunState;
  opc: UaStatus;
  /** Only on projects with Modbus devices. */
  modbus?: ModbusStatus;
  plcLock?: string;
  /** Only while a client PC hosts the sequences and server takeover is on. */
  takeover?: TakeoverStatus;
  /** The other machine that runs the event scripts now. */
  scriptsOn?: string;
  quality?: Qualities;
};
/** A `feed` event as sent. A panel that declared its tags gets them in full once, then `delta` frames holding only
 * the values that changed, null marking one that became unavailable. */
export type FeedFrame = Omit<Feed, "values" | "quality"> & {
  values: Record<string, Value | null>;
  quality?: Record<string, Qualities[string] | null>;
  delta?: true;
};

export function applyFeed(previous: Feed | undefined, frame: FeedFrame): Feed {
  const { delta, values, quality, ...rest } = frame;
  const merged: Values = delta ? { ...previous?.values } : {};
  const marks: Qualities = delta ? { ...previous?.quality } : {};
  for (const [id, value] of Object.entries(values)) {
    if (value === null) delete merged[id];
    else merged[id] = value;
  }
  if (quality) {
    for (const [id, mark] of Object.entries(quality)) {
      if (mark === null) delete marks[id];
      else marks[id] = mark;
    }
  } else if (!delta) {
    return { ...rest, values: merged };
  }
  return { ...rest, values: merged, ...(Object.keys(marks).length ? { quality: marks } : {}) };
}
/** `shelves` is absent from stations that predate alarm shelving. */
export type Events = { alarms: Alarm[]; entries: Entry[]; shelves?: Shelf[] };
/** A project at one moment, for a picture of it. */
export type Snapshot = { config: Config; feed: Feed; alarms: Alarm[]; history: Sample[] };
export type Command =
  | { kind: "opc"; connect: boolean; revision: string }
  | { kind: "write"; id: string; value: Value; expected: Value }
  | { kind: "ack"; id: number }
  | { kind: "shelve"; ruleId: string; minutes: ShelveMinutes; reason: string }
  | { kind: "unshelve"; ruleId: string }
  | { kind: "stop" }
  | { kind: "takeover"; action: TakeoverAction }
  | { kind: "start"; revision: string }
  | { kind: "apply"; index: number; revision: string }
  | { kind: "save"; project: Project; revision: string };
