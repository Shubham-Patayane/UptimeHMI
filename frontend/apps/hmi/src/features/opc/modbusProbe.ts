import type { ModbusProbe, ModbusSource } from "@uptimehmi/model/modbus.ts";
import { api } from "@uptimehmi/station-client/connection.ts";

/** Reads one device once, with settings that need not be saved yet. */
export const tryModbus = (source: ModbusSource) => api<ModbusProbe>("modbus/probe", source);
