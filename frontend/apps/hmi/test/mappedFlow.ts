import type { Mapping } from "@uptimehmi/model/opc.ts";
import { tags } from "@uptimehmi/model/tags.ts";

export const flow = tags.find((t) => t.id === "flow")!;
export const mapped: Mapping = { ...flow, id: "ua_flow", node: "ns=1;s=Flow", writable: false };
