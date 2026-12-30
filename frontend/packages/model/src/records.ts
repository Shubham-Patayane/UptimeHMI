import type { Severity } from "./alarms.ts";
import type { Qualities, Values } from "./tags.ts";

export type Sample = { at: number; values: Values; quality?: Qualities };

export type Alarm = {
  id: number;
  ruleId: string;
  tag: string;
  severity: Severity;
  label: string;
  raisedAt: number;
  clearedAt: number | null;
  clearReason: "normal" | "disabled" | "removed" | "changed" | "restart" | "shelved" | null;
  ackBy: string | null;
  ackAt: number | null;
};

/** A shelved rule neither raises nor notifies until `until` (null: until unshelved). */
export type Shelf = {
  ruleId: string;
  by: string;
  at: number;
  until: number | null;
  reason: string;
};

export type Entry = { at: number; actor: string; action: string; detail: string };
