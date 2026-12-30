import type { ManagedProject } from "@uptimehmi/model/managed.ts";
import { ScreenPicture } from "@uptimehmi/screens/stage/ScreenPicture.tsx";
import { healthOf } from "./health.ts";
import { useSnapshot } from "./useSnapshot.ts";

/** The start page of a running project with its values, grey while a PLC does not answer. */
export function ProjectPicture({ project }: { project: ManagedProject }) {
  const snapshot = useSnapshot(project.id);
  return (
    <div className="project-picture">
      {snapshot && (
        <ScreenPicture
          snapshot={snapshot}
          label={`Start page of ${project.name}`}
          faded={healthOf(project) === "lost"}
        />
      )}
    </div>
  );
}
