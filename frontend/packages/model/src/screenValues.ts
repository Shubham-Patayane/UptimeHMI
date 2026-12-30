import type { Mapping, Source } from "./opc.ts";
import type { Feed, Project } from "./protocol.ts";
import { sharedSignals } from "./sharedTags.ts";
import type { Values } from "./tags.ts";
import { virtualSignals } from "./virtual.ts";

/** The PLC source with every tag a screen can show. The shared and calculated tags carry no `node`, so nothing
 * treats them as PLC signals. */
export function screenSource(
  project: Pick<Project, "opc" | "modbus" | "sharedTags" | "virtualTags">,
): Source {
  const { opc, modbus, sharedTags = [], virtualTags = [] } = project;
  const others = [...sharedSignals(sharedTags), ...virtualSignals(virtualTags)];
  const tags = [...opc.tags, ...(modbus?.tags ?? []), ...others] as Mapping[];
  return { ...opc, tags };
}

/** Leaves out the values nobody should rely on: old, bad or from a PLC that is not connected. */
export function trustedValues(
  { values, quality = {}, opc }: Pick<Feed, "values" | "quality" | "opc">,
  source: Source,
  online: boolean,
): Values {
  const good = { ...values };
  for (const tag of source.tags)
    if (!online || opc?.state !== "online" || opc.faults[tag.id]) delete good[tag.id];
  for (const [id, mark] of Object.entries(quality ?? {}))
    if (!mark.good || mark.stale) delete good[id];
  return good;
}
