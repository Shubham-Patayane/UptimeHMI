import type { ManagedProject } from "@uptimehmi/model/managed.ts";
import { summary } from "./summary.ts";

/** Says in a sentence or two how the projects are. */
export function BoardSummary({ projects, now }: { projects: ManagedProject[]; now: number }) {
  const { lead, text } = summary(projects, now);
  return (
    <p className="board-summary">
      {lead && <b>{lead}</b>} {text}
    </p>
  );
}
