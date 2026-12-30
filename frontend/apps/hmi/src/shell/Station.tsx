import type { CSSProperties, ReactNode } from "react";
import { Brand } from "./Brand.tsx";
import { Rail } from "./Rail.tsx";
import { RailDock } from "./RailDock.tsx";
import { RuntimeBar } from "./RuntimeBar.tsx";
import { TopBar } from "./TopBar.tsx";
import { useRail } from "./useRail.ts";
import { Views } from "./Views.tsx";
import type { ViewScope } from "./viewScope.ts";

type Props = {
  scope: ViewScope;
  toast: string;
  /** Theme and language, also shown in the full-screen view. */
  pickers: ReactNode;
  actions: ReactNode;
  onSignOut: () => void;
};

/** One open project: the side menu, the bar at the top and the page. */
export function Station({ scope, toast, pickers, actions, onSignOut }: Props) {
  const { user, lang, online, project, feed, active, fullscreen, designing, ownWindow } = scope;
  const rail = useRail();
  const bare = fullscreen || ownWindow;
  const state = [
    "shell",
    !online && "stale",
    fullscreen && "runtime",
    (ownWindow || (!fullscreen && !rail.pinned)) && "rail-collapsed",
    designing && "designing",
  ];
  return (
    <div
      className={state.filter(Boolean).join(" ")}
      style={{ "--rail-width": `${rail.width}px` } as CSSProperties}
    >
      {!bare && (
        <RailDock rail={rail}>
          {(onPin) => (
            <Rail
              brand={<Brand />}
              user={user}
              lang={lang}
              active={active}
              alarmCount={scope.alarms.length}
              mini={rail.mini}
              pinned={rail.pinned}
              onPin={onPin}
              onSignOut={onSignOut}
            />
          )}
        </RailDock>
      )}
      <div className="main">
        {fullscreen ? (
          <RuntimeBar
            project={project}
            lang={lang}
            online={online}
            pageId={scope.pageId}
            onPage={scope.setPageId}
            pickers={pickers}
          />
        ) : ownWindow ? null : (
          <TopBar
            lang={lang}
            online={online}
            clients={feed.clients}
            at={feed.at}
            railOpen={rail.pinned}
            onToggleRail={rail.toggle}
            simulator={active === "recipes" && project.recipes.every((r) => !r.values)}
            listed={scope.canEdit || !!user.projects}
            actions={
              <>
                {pickers}
                {actions}
              </>
            }
          />
        )}
        <Views scope={scope} />
      </div>
      {toast && (
        <div className="toast" role="status">
          {toast}
        </div>
      )}
    </div>
  );
}
