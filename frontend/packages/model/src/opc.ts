import type { Tag } from "./tags.ts";

type WriteRole = "operator" | "engineer" | "admin";

export const demoEndpoint = "opc.tcp://127.0.0.1:4848/uptimehmi";
export const emptySource: Source = { endpoint: demoEndpoint, tags: [] };
export const tagLimit = 256;
export const maxDecimals = 6;
export const extraEndpointLimit = 16;
export const plcNameLimit = 40;
/** `deadband` asks the server to report a numeric value only once it moves by more than this absolute amount.
 * `writeRoles` lists the roles that may write a writable tag; omitted keeps the usual operator-or-higher check.
 * `endpoint` names another PLC on this project; omitted keeps the primary `endpoint`. */
export type Mapping = Tag & {
  node: string;
  deadband?: number;
  writeRoles?: WriteRole[];
  endpoint?: string;
};
export const writeRoleChoices: WriteRole[] = ["operator", "engineer", "admin"];
export type Source = {
  endpoint: string;
  tags: Mapping[];
  endpoints?: string[];
  /** What people call each PLC, by its address. */
  names?: Record<string, string>;
};

export function tagEndpoint(tag: { endpoint?: string }, primary: string): string {
  return tag.endpoint ? endpointUrl(tag.endpoint) : primary;
}

/** Every PLC the project reads over OPC UA, the first one first. */
export const sourceEndpoints = (source: Source): string[] => [
  source.endpoint,
  ...(source.endpoints ?? []),
];

/** An address without the part that is the same for every PLC. */
export const plcName = (url: string) => url.replace(/^opc\.tcp:\/\//, "");

/** What people call this PLC: the name an engineer gave it, or its address. */
export const plcLabel = (source: Source, url: string) => source.names?.[url] ?? plcName(url);

export type UaStatus = {
  state: "off" | "connecting" | "online" | "retrying";
  message: string;
  lastRead: number | null;
  faults: Record<string, string>;
  /** With several PLCs, the state of each by its address. The project is online while any of them is. */
  plcs?: Record<string, Pick<UaStatus, "state" | "message" | "lastRead">>;
};
export type BrowseItem = { label: string; node: string; folder: boolean; type?: Tag["type"] };
export type BrowsePage = { items: BrowseItem[]; truncated: boolean };
/** A variable found by searching a folder and all folders below it. Range and unit are there when the PLC gives them. */
export type FoundItem = {
  label: string;
  path: string;
  node: string;
  type: Tag["type"];
  min?: number;
  max?: number;
  unit?: string;
};
export type FoundPage = { items: FoundItem[]; skipped: number; truncated: boolean };

export function endpointUrl(value: unknown): string {
  if (
    typeof value !== "string" ||
    value.length > 256 ||
    !/^opc\.tcp:\/\/[a-zA-Z0-9.-]+:\d{1,5}(?:\/[\w./-]*)?$/.test(value)
  ) {
    throw new Error("Use opc.tcp://host:port/path without credentials");
  }
  const port = Number(value.split(":")[2].split("/")[0]);
  if (port < 1 || port > 65535) throw new Error("Invalid OPC UA port");
  return value;
}

export function nodeId(value: unknown) {
  if (
    typeof value !== "string" ||
    value.length > 256 ||
    /\p{Cc}/u.test(value) ||
    !/^(?:ns=\d{1,5};)?(?:s=.+|i=\d{1,10}|g=[a-fA-F0-9]{8}(?:-[a-fA-F0-9]{4}){3}-[a-fA-F0-9]{12})$/.test(
      value,
    )
  ) {
    throw new Error("Use a string, numeric or GUID NodeId, e.g. ns=1;s=Pressure");
  }
  const [, ns, numeric] = /^(?:ns=(\d+);)?(?:i=(\d+))?/.exec(value)!;
  if (Number(ns) > 65535 || Number(numeric) > 4294967295) throw new Error("NodeId out of range");
  return value;
}

function parseNames(raw: unknown, allowed: Set<string>): Record<string, string> {
  if (raw == null) return {};
  if (typeof raw !== "object" || Array.isArray(raw)) throw new Error("Invalid PLC names");
  const names: Record<string, string> = {};
  for (const [url, name] of Object.entries(raw)) {
    if (!allowed.has(url))
      throw new Error("A PLC name belongs to an address this project does not use");
    if (typeof name !== "string" || name.length > plcNameLimit || /\p{Cc}/u.test(name))
      throw new Error(`Use a PLC name of up to ${plcNameLimit} characters`);
    if (name.trim()) names[url] = name.trim();
  }
  const all = Object.values(names).map((name) => name.toLowerCase());
  if (new Set(all).size !== all.length) throw new Error("Two PLCs have the same name");
  return names;
}

export function parseSource(input: Source): Source {
  const endpoint = endpointUrl(input?.endpoint);
  const extra: string[] = [];
  if (input?.endpoints != null) {
    if (!Array.isArray(input.endpoints) || input.endpoints.length > extraEndpointLimit) {
      throw new Error(`Use up to ${extraEndpointLimit} extra OPC UA endpoints`);
    }
    extra.push(...input.endpoints.map(endpointUrl));
    if (extra.includes(endpoint) || new Set(extra).size !== extra.length) {
      throw new Error("Extra endpoints must be unique and differ from the primary");
    }
  }
  if (!Array.isArray(input.tags) || input.tags.length > tagLimit)
    throw new Error(`Use up to ${tagLimit} OPC UA tags`);
  const ids = new Set<string>();
  const nodes = new Set<string>();
  const allowed = new Set([endpoint, ...extra]);
  const tags = input.tags.map((tag): Mapping => {
    // Projects saved before HMI writes existed may omit the flag; they stay read-only.
    const writable: unknown = tag?.writable ?? false;
    if (
      !tag ||
      typeof tag.id !== "string" ||
      !/^ua_[\w-]{1,40}$/.test(tag.id) ||
      ids.has(tag.id) ||
      typeof writable !== "boolean" ||
      !["boolean", "number"].includes(tag.type)
    )
      throw new Error("Invalid OPC UA tag");
    const { id, label, unit, min, max, type } = tag;
    const node = nodeId(tag.node);
    const mappedEndpoint = tag.endpoint ? endpointUrl(tag.endpoint) : endpoint;
    if (!allowed.has(mappedEndpoint)) throw new Error("Tag endpoint is not listed on this source");
    if (nodes.has(`${mappedEndpoint}\n${node}`)) throw new Error("This node is already mapped");
    if (
      typeof label !== "string" ||
      !label.trim() ||
      label.length > 48 ||
      typeof unit !== "string" ||
      unit.length > 16 ||
      /\p{Cc}/u.test(label + unit)
    )
      throw new Error("Invalid tag label or unit");
    if (
      !Number.isFinite(min) ||
      !Number.isFinite(max) ||
      min >= max ||
      !Number.isFinite(max - min)
    ) {
      throw new Error("Enter a valid display range: minimum below maximum");
    }
    // Mappings saved before display decimals existed omit them and keep automatic precision.
    const { decimals } = tag;
    if (
      decimals !== undefined &&
      (type !== "number" || !Number.isInteger(decimals) || decimals < 0 || decimals > maxDecimals)
    )
      throw new Error(`Decimals must be a whole number from 0 to ${maxDecimals} on a numeric tag`);
    const { deadband } = tag;
    if (
      deadband !== undefined &&
      (type !== "number" ||
        typeof deadband !== "number" ||
        !Number.isFinite(deadband) ||
        deadband < 0 ||
        deadband > max - min)
    )
      throw new Error("Deadband must be from 0 to the display range on a numeric tag");
    const { writeRoles } = tag;
    if (
      writeRoles !== undefined &&
      (!writable ||
        !Array.isArray(writeRoles) ||
        !writeRoles.length ||
        writeRoles.some((role) => !writeRoleChoices.includes(role)) ||
        new Set(writeRoles).size !== writeRoles.length)
    ) {
      throw new Error(
        "Write roles must be a non-empty list of operator, engineer or admin on a writable tag",
      );
    }
    ids.add(id);
    nodes.add(`${mappedEndpoint}\n${node}`);
    return {
      id,
      label: label.trim(),
      type,
      unit: unit.trim(),
      min,
      max,
      node,
      writable,
      ...(decimals === undefined ? {} : { decimals }),
      ...(deadband === undefined ? {} : { deadband }),
      ...(writeRoles === undefined ? {} : { writeRoles }),
      ...(mappedEndpoint === endpoint ? {} : { endpoint: mappedEndpoint }),
    };
  });
  const names = parseNames(input.names, allowed);
  return {
    endpoint,
    tags,
    ...(extra.length ? { endpoints: extra } : {}),
    ...(Object.keys(names).length ? { names } : {}),
  };
}

// True when a control bound to this tag writes to real equipment rather than the simulator.
export function writesPlc(tag: Tag): boolean {
  return "node" in tag && tag.writable;
}
