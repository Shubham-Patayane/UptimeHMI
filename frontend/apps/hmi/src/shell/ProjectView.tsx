import { parseLayout } from "@uptimehmi/model/screens.ts";
import { tags } from "@uptimehmi/model/tags.ts";
import { managedId } from "@uptimehmi/station-client/connection.ts";
import { CopyScreens } from "../features/projects/CopyScreens.tsx";
import { ProjectFolder } from "../features/station/ProjectFolder.tsx";
import { ProjectTools } from "../features/station/ProjectTools.tsx";
import { Themes } from "../features/themes/Themes.tsx";
import type { ViewScope } from "./viewScope.ts";

/** The Project page: its name and file, its folder, its themes and copies to other stations. */
export function ProjectView({ scope }: { scope: ViewScope }) {
  const { user, online, project, mapped, calc, canEdit, manual, bundleId, save, pickTheme } = scope;
  return (
    <div className="stack">
      <ProjectTools project={project} editable={canEdit && !!manual} save={save} />
      {canEdit && managedId && (
        <ProjectFolder
          project={managedId}
          canChoose={user.role === "admin" || !!user.local}
          editable={!!manual}
        />
      )}
      {canEdit && (
        <Themes
          themes={project.themes ?? []}
          editable={!!manual}
          save={(themes) => save({ themes })}
          pick={pickTheme}
        />
      )}
      {canEdit && (
        <CopyScreens
          projectId={bundleId}
          projectName={project.name}
          layout={project.layout}
          opc={project.opc}
          onImport={(bundle) => {
            if (!online) throw new Error("Station disconnected");
            const layout = parseLayout(bundle.layout, [...tags, ...mapped, ...calc]);
            save({ layout }).catch(() => undefined);
          }}
        />
      )}
    </div>
  );
}
