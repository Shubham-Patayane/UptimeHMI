/** The server standing in for a client PC that runs the sequences. Twin of backend station/sequences/control.py. */
import type { Mapping } from "./opc.ts";

export const takeoverRoles = ["owner", "clientBeat", "serverBeat", "step"] as const;
export type TakeoverRole = (typeof takeoverRoles)[number];
/** The PLC tags that decide who is in control, and what happens to an interrupted sequence. */
export type TakeoverSettings = Record<TakeoverRole, string> & {
  resume: "ask" | "auto";
  /** Whether the client PC gets control back by itself or after a person agreed. */
  handBack: "ask" | "auto";
};
/** A sequence the client PC did not finish. */
export type InterruptedRun = {
  name: string;
  step: number;
  /** False when the sequence was changed since, so it cannot go on from that step. */
  possible: boolean;
  note: string;
  auto: boolean;
};
/** `holding` while the server is in control instead of the client PC; `ready` once that PC could go on. */
export type TakeoverStatus = { holding: boolean; offer: InterruptedRun | null; ready: boolean };
/** What an operator can decide while the server is in control. */
export type TakeoverAction = "continue" | "dismiss" | "return";

export const takeoverRoleNames: Record<TakeoverRole, string> = {
  owner: "who is in control",
  clientBeat: "the client heartbeat",
  serverBeat: "the server heartbeat",
  step: "the running step",
};

export function parseTakeover(input: unknown, mappings: Mapping[]): TakeoverSettings | undefined {
  if (input === undefined || input === null) return undefined;
  if (typeof input !== "object" || Array.isArray(input))
    throw new Error("Invalid server takeover settings");
  const value = input as Record<string, unknown>;
  const used = takeoverRoles.map((role) => {
    const tag = mappings.find((m) => m.id === value[role]);
    if (tag?.type !== "number")
      throw new Error(
        `Server takeover: choose a numeric OPC UA tag for ${takeoverRoleNames[role]}`,
      );
    if (role !== "owner" && !tag.writable)
      throw new Error(`Server takeover: ${tag.label} must allow writes from the HMI`);
    return tag;
  });
  if (new Set(used.map((tag) => tag.id)).size !== used.length)
    throw new Error("Server takeover: choose four different tags");
  if (new Set(used.map((tag) => tag.endpoint)).size !== 1)
    throw new Error("Server takeover: the four tags must be on the same PLC");
  if (value.resume !== "ask" && value.resume !== "auto")
    throw new Error("Server takeover: choose what happens to an interrupted sequence");
  // Projects saved before this was a choice ask, too.
  const handBack = value.handBack === undefined ? "ask" : value.handBack;
  if (handBack !== "ask" && handBack !== "auto")
    throw new Error("Server takeover: choose how the client PC gets control back");
  const [owner, clientBeat, serverBeat, step] = used.map((tag) => tag.id);
  return { owner, clientBeat, serverBeat, step, resume: value.resume, handBack };
}
