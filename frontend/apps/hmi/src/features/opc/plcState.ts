import type { UaStatus } from "@uptimehmi/model/opc.ts";

const states: Record<UaStatus["state"], string> = {
  off: "Disconnected",
  connecting: "Connecting",
  online: "Online",
  retrying: "Retrying",
};

export const plcState = (state: UaStatus["state"] = "off") => states[state];

/** The status of one PLC. One that was just added has none until the station reports it. */
export const ownStatus = (status: UaStatus | undefined, url: string, first: string) =>
  status?.plcs?.[url] ?? (url === first ? status : undefined);
