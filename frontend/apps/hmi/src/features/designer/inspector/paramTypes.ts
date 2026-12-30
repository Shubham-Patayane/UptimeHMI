import type { Param } from "@uptimehmi/model/screens.ts";

export const paramTypeNames: Record<Param["type"], string> = {
  number: "Number",
  boolean: "On/off",
};
