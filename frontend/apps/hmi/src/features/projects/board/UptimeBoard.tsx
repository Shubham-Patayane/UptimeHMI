import { useState } from "react";
import type { ManagedProject, ProjectAction } from "@uptimehmi/model/managed.ts";
import { RowTable } from "../../../components/RowTable.tsx";
import { TimeScale, ToneLegend } from "../../../components/TimeBar.tsx";
import { byAttention, DAY, needsHelp } from "./health.ts";
import { ProjectRow } from "./ProjectRow.tsx";
import "./board.css";

const legend = [
  { tone: "ok", label: "Running" },
  { tone: "warn", label: "Alarm active" },
  { tone: "bad", label: "PLC not answering or failed" },
  { tone: "off", label: "Stopped" },
] as const;

type Props = {
  projects: ManagedProject[];
  now: number;
  disabled: boolean;
  act: (command: ProjectAction) => void;
  /** Left out for accounts that may not delete projects. */
  onDelete?: (project: ManagedProject) => void;
};

/** All projects with their last 24 hours, those that need someone first. */
export function UptimeBoard({ projects, now, disabled, act, onDelete }: Props) {
  const sorted = [...projects].sort(byAttention);
  // The first project in trouble is open until someone closes it.
  const worst = sorted.find(needsHelp)?.id;
  const [opened, setOpened] = useState<Record<string, boolean>>({});
  const range = { from: now - DAY, to: now };
  return (
    <section className="card uptime-board">
      <RowTable
        className="uptime-list"
        columns={["Project", <TimeScale range={range} />, "Uptime", "Panels", ""]}
      >
        {sorted.map((project) => {
          const open = opened[project.id] ?? project.id === worst;
          return (
            <ProjectRow
              key={project.id}
              project={project}
              now={now}
              open={open}
              onToggle={() => setOpened({ ...opened, [project.id]: !open })}
              disabled={disabled}
              act={act}
              onDelete={onDelete && (() => onDelete(project))}
            />
          );
        })}
      </RowTable>
      <footer>
        <ToneLegend items={[...legend]} />
      </footer>
    </section>
  );
}
