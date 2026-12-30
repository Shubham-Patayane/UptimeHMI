import type { ManagedProject } from "@uptimehmi/model/managed.ts";
import { duration, since } from "@uptimehmi/model/time.ts";
import { StatusLabel } from "../../../components/StatusLabel.tsx";
import { plcSummary } from "../plcSummary.ts";
import { stateLabels } from "../projectStates.ts";
import { healthOf, healthSince, silent, tones } from "./health.ts";

/** The state of a project in words: what is wrong, or since when it runs. */
export function ProjectState({ project, now }: { project: ManagedProject; now: number }) {
  const health = healthOf(project);
  const from = healthSince(project);
  const began = from !== undefined && `since ${since(from, now)}`;
  let label = stateLabels[project.state];
  let detail = began;
  if (health === "lost") {
    const plcs = silent(project).length;
    label = plcs === 1 ? "PLC does not answer" : `${plcs} PLCs do not answer`;
    detail = from !== undefined && now - from >= 60_000 && `for ${duration(now - from)}`;
  } else if (health === "alarm" && project.alarms) {
    const { count } = project.alarms;
    label = count === 1 ? "1 alarm" : `${count} alarms`;
    detail = project.alarms.label;
  } else if (health === "ok") {
    const plcs = project.plcs ?? [];
    const plc = plcSummary(plcs);
    if (project.sequence) detail = "with a sequence";
    else if (plcs.length && plc.state !== "online") detail = plc.text;
  }
  return (
    <StatusLabel tone={tones[health]} label={label}>
      {detail}
    </StatusLabel>
  );
}
