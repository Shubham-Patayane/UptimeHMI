import type { UaStatus } from "./opc.ts";
import type { TakeoverStatus } from "./takeover.ts";

/** A PLC of a project. In a project that is stopped every PLC is `off`. */
export type ManagedPlc = {
  kind: "opc" | "modbus";
  name: string;
  address: string;
  state: "off" | "connecting" | "online" | "retrying";
  tags: number;
};

/** A stretch of time in which a project stayed in one state. `lost`: a PLC did not answer. */
export type UptimeSpan = {
  from: number;
  to: number;
  state: "ok" | "alarm" | "lost" | "error" | "stopped";
  /** The alarm or the PLCs it is about, "" otherwise. */
  note: string;
};

export type ManagedProject = {
  id: string;
  name: string;
  pages: number;
  tags: number;
  state: "running" | "starting" | "stopped" | "stopping" | "error";
  panels: number;
  sequence: boolean;
  opc?: UaStatus["state"];
  error?: string;
  plcs?: ManagedPlc[];
  /** The active alarms: how many, and the name of the newest. Only while the project runs. */
  alarms?: { count: number; label: string };
  /** The last 24 hours, oldest first. Time the server did not watch is a gap. */
  uptime?: UptimeSpan[];
};

export type ProjectAction =
  | { action: "create"; id: string; name: string; folder?: string }
  | { action: "start" | "stop"; id: string }
  /** `confirm` is what the user typed, see `deletePhrase`. */
  | { action: "delete"; id: string; confirm: string };

/** What has to be typed to delete a project. The server asks for the same text. */
export const deletePhrase = (name: string) => `delete/${name}`;

/** One project a client PC works for: what it logs and whether it runs the sequences. */
export type ClientJob = {
  id: string;
  name: string;
  running: boolean;
  logging: {
    enabled: boolean;
    state: string;
    /** Set while the server logs in the PC's place. */
    cover: { since: number; rows: number; state: string; error: string | null } | null;
  } | null;
  sequences: {
    run: "running" | "idle" | "unknown";
    last: string | null;
    takeover: TakeoverStatus | null;
  } | null;
};

/** A client PC as the projects server sees it. */
export type ClientPc = {
  id: string;
  name: string;
  online: boolean;
  seen: number | null;
  projects: ClientJob[];
};
