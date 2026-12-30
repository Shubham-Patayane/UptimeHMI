/** Modbus TCP source. Tags use `mb_` ids. Twin of backend station/opc/modbus.py. */

export const modbusPort = 502;
export const modbusTagLimit = 256;
export const modbusDeviceLimit = 32;
/** The device of projects saved when they could have only one. */
const firstDevice = "device1";
export const modbusTables = ["holding", "input", "coil", "discrete"] as const;
export type ModbusTable = (typeof modbusTables)[number];
export const modbusFormats = ["uint16", "int16", "uint32", "int32", "float32"] as const;
export type ModbusFormat = (typeof modbusFormats)[number];
export type ModbusTag = {
  id: string;
  label: string;
  type: "number" | "boolean";
  unit: string;
  min: number;
  max: number;
  /** The `id` of its device. */
  device: string;
  table: ModbusTable;
  /** Counted from 0, as sent on the wire. */
  address: number;
  /** Numbers only: how the register holds the value, and value = raw × scale + offset. */
  format?: ModbusFormat;
  scale?: number;
  offset?: number;
  decimals?: number;
  /** On/off tags in a register only: which of its 16 bits. */
  bit?: number;
  writable: boolean;
  node: string;
};
export type ModbusDevice = {
  id: string;
  name: string;
  host: string;
  port: number;
  unit: number;
  /** Which register of a 32-bit number comes first. */
  wordOrder: "high" | "low";
};
export type ModbusSource = { devices: ModbusDevice[]; tags: ModbusTag[] };
/** One attempt to read before saving. */
export type ModbusProbe = {
  values: Record<string, number | boolean>;
  faults: Record<string, string>;
};

export const emptyModbus: ModbusSource = { devices: [], tags: [] };

export const isModbus = (tag: { id: string }) => tag.id.startsWith("mb_");
const isRegister = (table: unknown) => table === "holding" || table === "input";
const isWide = (format: ModbusFormat) => format.endsWith("32");
const whole = (value: unknown, low: number, high: number): value is number =>
  Number.isInteger(value) && (value as number) >= low && (value as number) <= high;

export function parseModbus(raw: unknown): ModbusSource {
  if (raw == null) return emptyModbus;
  if (typeof raw !== "object" || Array.isArray(raw)) throw new Error("Invalid Modbus source");
  const input = raw as Record<string, unknown>;
  const { tags } = input;
  // Saved when a project had one device, without a name.
  const listed =
    "host" in input && input.devices == null
      ? [{ ...input, id: firstDevice, name: "Modbus device" }]
      : input.devices;
  if (!Array.isArray(listed) || listed.length > modbusDeviceLimit)
    throw new Error(`Use up to ${modbusDeviceLimit} Modbus devices`);
  if (!Array.isArray(tags) || tags.length > modbusTagLimit)
    throw new Error(`Use up to ${modbusTagLimit} Modbus tags`);
  const devices = listed.map(parseDevice);
  const known = new Set(devices.map((device) => device.id));
  const names = new Set(devices.map((device) => device.name.toLowerCase()));
  if (known.size < devices.length || names.size < devices.length)
    throw new Error("Give each Modbus device its own name");
  const ids = new Set<string>();
  return { devices, tags: tags.map((tag) => parseTag(tag, ids, known)) };
}

function parseDevice(raw: unknown): ModbusDevice {
  if (!raw || typeof raw !== "object" || Array.isArray(raw))
    throw new Error("Invalid Modbus device");
  const { id, name, host, port, unit = 1, wordOrder = "high" } = raw as Record<string, unknown>;
  if (typeof id !== "string" || !/^[a-z0-9_-]{1,40}$/.test(id))
    throw new Error("Invalid Modbus device");
  if (typeof name !== "string" || !name.trim() || name.length > 48 || /\p{Cc}/u.test(name))
    throw new Error("Give the Modbus device a name of up to 48 characters");
  if (typeof host !== "string" || host.length > 253 || !/^[a-zA-Z0-9.\-:_]+$/.test(host))
    throw new Error("Enter the device address, for example 192.168.0.10");
  if (!whole(port, 1, 65535)) throw new Error("Invalid Modbus port");
  if (!whole(unit, 0, 255)) throw new Error("Modbus unit must be 0–255");
  if (wordOrder !== "high" && wordOrder !== "low") throw new Error("Invalid Modbus word order");
  return { id, name: name.trim(), host, port, unit, wordOrder };
}

function parseTag(tag: unknown, ids: Set<string>, devices: Set<string>): ModbusTag {
  if (!tag || typeof tag !== "object" || Array.isArray(tag)) throw new Error("Invalid Modbus tag");
  const item = tag as Record<string, unknown>;
  const { id, type, table, address } = item;
  const writable = item.writable == null ? false : item.writable;
  const unit = item.unit || "";
  if (
    typeof id !== "string" ||
    !/^mb_[\w-]{1,40}$/.test(id) ||
    ids.has(id) ||
    (type !== "boolean" && type !== "number") ||
    !modbusTables.includes(table as ModbusTable) ||
    typeof writable !== "boolean" ||
    typeof item.label !== "string" ||
    !item.label.trim() ||
    item.label.length > 48 ||
    typeof unit !== "string" ||
    unit.length > 16
  )
    throw new Error("Invalid Modbus tag");
  const label = item.label.trim();
  const device = item.device === undefined ? firstDevice : item.device;
  if (typeof device !== "string" || !devices.has(device))
    throw new Error(`${label}: choose the Modbus device it comes from`);
  if (!whole(address, 0, 65535))
    throw new Error(`${label}: the address must be a whole number from 0 to 65535`);
  if (type === "number" && !isRegister(table))
    throw new Error("Boolean Modbus tags use coils; numeric tags use holding registers");
  if (writable && table !== "holding" && table !== "coil")
    throw new Error(`${label}: only holding registers and coils can be written`);
  const low = item.min === undefined ? 0 : item.min;
  const high = item.max === undefined ? (type === "boolean" ? 1 : 65535) : item.max;
  if (
    typeof low !== "number" ||
    typeof high !== "number" ||
    !Number.isFinite(low) ||
    !Number.isFinite(high) ||
    low >= high
  )
    throw new Error("Enter a valid display range: minimum below maximum");
  const details =
    type === "number" ? numberOf(item, label, address) : bitOf(item, label, table, writable);
  ids.add(id);
  return {
    id,
    label,
    type,
    unit,
    min: low,
    max: high,
    device,
    table: table as ModbusTable,
    address,
    ...details,
    writable,
    node: `${String(table)}:${address}${"bit" in details ? `.${details.bit}` : ""}`,
  };
}

function numberOf(item: Record<string, unknown>, label: string, address: number) {
  const format = (item.format === undefined ? "uint16" : item.format) as ModbusFormat;
  const scale = item.scale === undefined ? 1 : item.scale;
  const offset = item.offset === undefined ? 0 : item.offset;
  const { decimals } = item;
  if (!modbusFormats.includes(format)) throw new Error(`${label}: unknown number format`);
  if (isWide(format) && address === 65535)
    throw new Error(`${label}: a 32-bit number needs two registers`);
  if (
    typeof scale !== "number" ||
    typeof offset !== "number" ||
    !Number.isFinite(scale) ||
    !scale ||
    !Number.isFinite(offset)
  )
    throw new Error(`${label}: the scale must be a number other than 0`);
  if (decimals != null && !whole(decimals, 0, 6))
    throw new Error("Decimals must be a whole number from 0 to 6 on a numeric tag");
  return { format, scale, offset, ...(decimals == null ? {} : { decimals }) };
}

function bitOf(item: Record<string, unknown>, label: string, table: unknown, writable: boolean) {
  if (!isRegister(table)) return {};
  const { bit } = item;
  if (bit == null)
    throw new Error("Boolean Modbus tags use coils; numeric tags use holding registers");
  if (!whole(bit, 0, 15)) throw new Error(`${label}: the bit must be from 0 to 15`);
  if (writable) throw new Error(`${label}: a single bit of a register can only be read`);
  return { bit };
}

/** The number many manuals print for an address, such as 40001 for the first holding register. */
export function manualAddress(table: ModbusTable, address: number): string {
  const block = { coil: 0, discrete: 1, input: 3, holding: 4 }[table];
  const digits = address < 9999 ? 4 : 5;
  return `${block}${String(address + 1).padStart(digits, "0")}`;
}
