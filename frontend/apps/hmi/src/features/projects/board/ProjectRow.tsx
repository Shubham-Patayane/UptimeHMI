import type { ManagedProject } from "@uptimehmi/model/managed.ts";
import { Row } from "../../../components/RowTable.tsx";
import { RowToggle } from "../../../components/RowToggle.tsx";
import { TimeBar } from "../../../components/TimeBar.tsx";
import { DAY, needsHelp, percent, stateWords, tones, uptimeShare } from "./health.ts";
import { ProjectButtons, type ProjectActions } from "./ProjectButtons.tsx";
import { ProjectDetails } from "./ProjectDetails.tsx";
import { ProjectState } from "./ProjectState.tsx";

type Props = ProjectActions & {
  project: ManagedProject;
  now: number;
  open: boolean;
  onToggle: () => void;
};

/** One project: its state, its last 24 hours and its buttons. Open it shows more. */
export function ProjectRow({ project, now, open, onToggle, ...actions }: Props) {
  const { name, panels, uptime = [] } = project;
  const share = percent(uptimeShare(uptime, now));
  return (
    <Row
      tone={needsHelp(project) ? "bad" : undefined}
      details={open && <ProjectDetails project={project} now={now} />}
    >
      <div className="project-name">
        <h2>
          <RowToggle open={open} onToggle={onToggle}>
            {name}
          </RowToggle>
        </h2>
        <ProjectState project={project} now={now} />
      </div>
      <TimeBar
        range={{ from: now - DAY, to: now }}
        parts={uptime.map(({ from, to, state, note }) => ({
          from,
          to,
          tone: tones[state],
          label: note ? `${stateWords[state]}: ${note}` : stateWords[state],
        }))}
        label={`The last 24 hours of ${name}, uptime ${share}`}
      />
      <span className="project-number" data-name="Uptime">
        {share}
      </span>
      <span className="project-number" data-name="Panels">
        {panels}
      </span>
      <ProjectButtons project={project} {...actions} />
    </Row>
  );
}
