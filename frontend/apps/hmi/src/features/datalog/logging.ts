import { askServer } from "@uptimehmi/station-client/request.ts";
import { askClientApp, type ClientAppAddress } from "../../clientApp.ts";

/** Data logging page helpers. Logging itself runs in the UptimeHMI client app on this PC. */

export type LogFormat = "csv" | "sqlite";
export type LogSource = "server" | "plc";
export type LogSettings = {
  enabled: boolean;
  tags: string[];
  rate: number;
  formats: LogFormat[];
  rotation: number;
  directory: string;
  sync: boolean;
  source: LogSource;
};
type SourceRates = { simulator: number; opc: number | null; opcState: string };
export type LogState = {
  state: "off" | "starting" | "logging" | "waiting" | "denied" | "error";
  error: string | null;
  rows: number;
  blank: number;
  lastRow: number | null;
  file: string | null;
  sources: SourceRates | null;
};
export type LoggerStatus = LogState & {
  client: string;
  project: string;
  defaultDirectory: string;
  config: LogSettings | null;
  sync: {
    state: string;
    error: string | null;
    pending: number;
    every: number;
    next: number | null;
  } | null;
};
export type ClientContact = {
  client: string;
  seen: number;
  pending: number;
  synced: number | null;
};
/** The server's side of logging for one project: the clients' sync plan and the server's own logger. */
export type ServerLogging = {
  every: number;
  request: number;
  /** Whether the server logs for a PC of this project that stopped. */
  cover: boolean;
  clients: ClientContact[];
  logging: LogState & { config: LogSettings | null };
};

export const rates = [1, 2, 5, 10];
export const rotations: [number, string][] = [
  [15, "Every 15 minutes"],
  [60, "Every hour"],
  [360, "Every 6 hours"],
  [1440, "Every 24 hours"],
];
export const syncPlans: [number, string][] = [[0, "Continuously"], ...rotations];
export const formats: [LogFormat, string][] = [
  ["csv", "CSV files"],
  ["sqlite", "SQLite database"],
];
export const defaultSettings = (directory: string): LogSettings => ({
  enabled: true,
  tags: [],
  rate: 1,
  formats: ["csv"],
  rotation: 60,
  directory,
  sync: false,
  source: "server",
});

/** The rules for what is logged and how, shared by logging on a PC and on the server. */
export function signalsProblem(settings: LogSettings): string | null {
  if (settings.enabled && !settings.tags.length) return "Choose at least one signal to log";
  if (!rates.includes(settings.rate)) return "Choose a sample rate of 1, 2, 5 or 10 Hz";
  if (!settings.formats.length) return "Choose CSV, SQLite or both";
  if (!rotations.some(([minutes]) => minutes === settings.rotation))
    return "Choose when to start a new CSV file";
  return null;
}

/** The same rules the client logger enforces, checked before asking the server for a grant. */
export function settingsProblem(settings: LogSettings): string | null {
  const problem = signalsProblem(settings);
  if (problem) return problem;
  const directory = settings.directory.trim();
  if (!/^([A-Za-z]:[\\/]|\\\\[^\\]+\\[^\\]+|\/)/.test(directory)) {
    return "Enter a full folder path, for example C:\\UptimeHMILogs";
  }
  return null;
}

/**
 * Where the chosen rate is faster than a source delivers. `measuredAt` is the rate the logger is
 * running at now: OPC UA is read faster only while a logger asks, so slower measurements say nothing.
 */
export function rateWarnings(
  rate: number,
  selected: string[],
  opcIds: string[],
  sources: SourceRates | null,
  measuredAt: number | null,
): string[] {
  const warnings: string[] = [];
  const simulated = selected.filter((id) => !opcIds.includes(id)).length;
  const opc = selected.length - simulated;
  const simulatorHz = sources?.simulator ?? 2;
  if (simulated && rate > simulatorHz) {
    warnings.push(
      `${simulated} simulator signal${simulated === 1 ? "" : "s"} update${simulated === 1 ? "s" : ""} ` +
        `${simulatorHz} times a second. At ${rate} Hz, rows without a new reading leave those cells empty.`,
    );
  }
  if (opc && sources && sources.opcState !== "online") {
    warnings.push("OPC UA is not connected. Its signals are logged once it reconnects.");
  } else if (
    opc &&
    sources?.opc != null &&
    measuredAt !== null &&
    measuredAt >= rate &&
    sources.opc < rate * 0.9
  ) {
    warnings.push(
      `The OPC UA server answers about ${sources.opc} reads a second, below ${rate} Hz. ` +
        "Rows without a new reading leave those cells empty.",
    );
  }
  return warnings;
}

/** Reading the PLC directly leaves simulator and calculated signals empty; say how many. */
export function plcWarning(selected: string[], opcIds: string[]): string | null {
  const others = selected.filter((id) => !opcIds.includes(id)).length;
  if (!others) return null;
  return (
    `${others} selected signal${others === 1 ? " is" : "s are"} not read from the PLC. ` +
    "Reading the PLC directly leaves those cells empty."
  );
}

export function describeState(
  status: LogState & { config: LogSettings | null },
  where = "on this PC",
): string {
  switch (status.state) {
    case "off":
      return `Logging is off ${where}`;
    case "starting":
      return "Starting…";
    case "logging":
      return "Logging";
    case "waiting":
      return `Waiting for the ${status.config?.source === "plc" ? "PLC" : "server"} · ${status.error ?? ""}`;
    case "denied":
      return `Logging access ended · ${status.error ?? ""}`;
    case "error":
      return status.error ?? "Cannot write logged data";
  }
}

export const callLogger = <T>(address: ClientAppAddress, path: string, body?: unknown) =>
  askClientApp<T>(address, path, { body });

/** The server's logging endpoints for a project: a GET without a body, otherwise a POST. */
export const callServer = <T>(project: string, path: string, body?: unknown) =>
  askServer<T>(`/api/datalog/${project}/${path}`, body);

export async function requestGrant(project: string, client: string): Promise<string> {
  const { token } = await askServer<{ token: string }>(
    "/api/datalog/grants",
    { project, client },
    { refused: "The server refused logging access" },
  );
  return token;
}
