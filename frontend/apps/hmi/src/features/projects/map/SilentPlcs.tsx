import { Unplug } from "lucide-react";
import type { ManagedProject } from "@uptimehmi/model/managed.ts";
import { silentPlcs } from "./mapParts.ts";

/** Says which PLCs do not answer. From three on, the red boxes on the map name them. */
export function SilentPlcs({ projects }: { projects: ManagedProject[] }) {
  const silent = silentPlcs(projects);
  if (!silent.length) return null;
  return (
    <div className="banner danger map-silent" role="alert">
      {silent.length > 2 ? (
        <div>
          <Unplug />
          <span>
            <b>{silent.length} PLCs</b> are not answering. Their projects show no new values from
            them.
          </span>
        </div>
      ) : (
        silent.map(({ project, plc }) => (
          <div key={`${project.id} ${plc.kind} ${plc.address}`}>
            <Unplug />
            <span>
              <b>{plc.name}</b> is not answering. {project.name} shows no new values from it.
            </span>
            <a
              className="btn"
              href={`/projects/${project.id}/#opc`}
              target="_blank"
              rel="noreferrer"
              aria-label={`Check connection of ${plc.name}`}
            >
              Check connection
            </a>
          </div>
        ))
      )}
    </div>
  );
}
