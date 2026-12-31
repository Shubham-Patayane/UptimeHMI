import { useEffect, type CSSProperties, type ReactNode } from "react";
import type { User } from "@uptimehmi/model/protocol.ts";
import { ControlRoom } from "../../features/projects/ControlRoom.tsx";
import { silentPlcs } from "../../features/projects/map/mapParts.ts";
import { SystemMap } from "../../features/projects/map/SystemMap.tsx";
import { ProblemReport } from "../../features/projects/ProblemReport.tsx";
import { SignInLog } from "../../features/projects/SignInLog.tsx";
import { UsagePing } from "../../features/projects/UsagePing.tsx";
import { useProjects } from "../../features/projects/useProjects.ts";
import { UsersPanel } from "../../features/projects/UsersPanel.tsx";
import { t, type Lang } from "../../i18n.ts";
import { Brand } from "../Brand.tsx";
import { RailDock } from "../RailDock.tsx";
import { useRail } from "../useRail.ts";
import { ServerBar } from "./ServerBar.tsx";
import { ServerRail } from "./ServerRail.tsx";
import { serverPages } from "./serverPages.ts";
import { useServerPage } from "./useServerPage.ts";
import "../../features/projects/projects.css";

type Props = {
  user: User;
  lang: Lang;
  expire: () => void;
  /** Theme, language, About and signing out. */
  actions: ReactNode;
  onSignOut: () => void;
};

/** The server without a project open: the side menu, the bar at the top and one of its pages. */
export function ServerShell({ user, lang, expire, actions, onSignOut }: Props) {
  const rail = useRail();
  const projects = useProjects(expire);
  const { page, go } = useServerPage(user);
  const [name, , text] = serverPages[page];
  const title = t(lang, name);
  useEffect(() => {
    document.title = `${title} · UptimeHMI`;
  }, [title]);
  return (
    <div
      className={`shell${rail.pinned ? "" : " rail-collapsed"}`}
      style={{ "--rail-width": `${rail.width}px` } as CSSProperties}
    >
      <RailDock rail={rail}>
        {(onPin) => (
          <ServerRail
            brand={<Brand />}
            user={user}
            lang={lang}
            active={page}
            onPick={go}
            silent={silentPlcs(projects.items ?? []).length}
            mini={rail.mini}
            pinned={rail.pinned}
            onPin={onPin}
            onSignOut={onSignOut}
          />
        )}
      </RailDock>
      <div className="main">
        <ServerBar railOpen={rail.pinned} onToggleRail={rail.toggle} actions={actions} />
        <main className="content projects">
          {page === "map" && (
            <SystemMap
              title={title}
              text={text}
              projects={projects}
              user={user}
              expire={expire}
              onCreated={() => go("control-room")}
            />
          )}
          {page === "control-room" && (
            <ControlRoom title={title} text={text} projects={projects} user={user} />
          )}
          {page === "users" && <UsersPanel title={title} text={text} user={user} expire={expire} />}
          {page === "sign-ins" && <SignInLog title={title} text={text} expire={expire} />}
          {page === "usage-ping" && <UsagePing title={title} text={text} expire={expire} />}
          {page === "problem-report" && <ProblemReport title={title} text={text} />}
        </main>
      </div>
    </div>
  );
}
