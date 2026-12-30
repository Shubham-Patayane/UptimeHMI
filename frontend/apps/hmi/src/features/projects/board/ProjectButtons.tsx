import { Check, DraftingCompass, MonitorPlay, Play } from "lucide-react";
import type { ManagedProject, ProjectAction } from "@uptimehmi/model/managed.ts";
import { MoreMenu } from "../../../components/MoreMenu.tsx";
import { useCopy } from "../../../components/useCopy.ts";
import { needsHelp } from "./health.ts";
import { projectMenu } from "./projectMenu.ts";

export type ProjectActions = {
  disabled: boolean;
  act: (command: ProjectAction) => void;
  /** Left out for accounts that may not delete projects. */
  onDelete?: () => void;
};

/** Open and design a running project or start a stopped one, and the menu with the rest. */
export function ProjectButtons({
  project,
  disabled,
  act,
  onDelete,
}: ProjectActions & { project: ManagedProject }) {
  const { id, name, state } = project;
  const base = `/projects/${id}/`;
  const { copied, copy } = useCopy();
  const urgent = needsHelp(project) ? "btn primary" : "btn";
  const copyLink = () => void copy(`${location.origin}${base}#screens`, "Copy panel link");
  return (
    <div className="project-buttons">
      {copied && (
        <span className="link-copied" role="status">
          <Check /> Link copied
        </span>
      )}
      {state === "running" ? (
        <>
          <a
            className={urgent}
            href={`${base}#screens`}
            target="_blank"
            rel="noreferrer"
            aria-label={`Open ${name}`}
          >
            <MonitorPlay />
            Open
          </a>
          <a
            className="btn"
            href={`${base}#designer`}
            target="_blank"
            rel="noreferrer"
            aria-label={`Design ${name}`}
          >
            <DraftingCompass />
            Design
          </a>
        </>
      ) : (
        <button
          className={urgent}
          disabled={disabled || state === "stopping" || state === "starting"}
          aria-label={`${state === "error" ? "Retry" : "Start"} ${name}`}
          onClick={() => act({ action: "start", id })}
        >
          <Play />
          {state === "error" ? "Retry" : "Start"}
        </button>
      )}
      <MoreMenu
        label={`More for ${name}`}
        items={projectMenu({ project, disabled, act, copyLink, onDelete })}
      />
    </div>
  );
}
