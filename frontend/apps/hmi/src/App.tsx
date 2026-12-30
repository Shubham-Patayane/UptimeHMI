import { useEffect, useState, type ReactNode } from "react";
import { canEngineer, type Project } from "@uptimehmi/model/protocol.ts";
import { api, managedId, useStation } from "@uptimehmi/station-client/connection.ts";
import { Empty } from "./components/Empty.tsx";
import { AssignedPanels } from "./features/projects/AssignedPanels.tsx";
import { forgetRunGrants } from "./features/sequences/hosts.ts";
import { forgetPages } from "./features/standby/address.ts";
import { useStandby } from "./features/standby/useStandby.ts";
import { loadLang, saveLang, t } from "./i18n.ts";
import { AccountActions } from "./shell/AccountActions.tsx";
import { Brand } from "./shell/Brand.tsx";
import { Login } from "./shell/Login.tsx";
import { LanguagePicker, ThemePicker } from "./shell/Pickers.tsx";
import { ShellProvider } from "./shell/session.tsx";
import type { ShellState } from "./shell/state.ts";
import { ServerShell } from "./shell/server/ServerShell.tsx";
import { Station } from "./shell/Station.tsx";
import { Unavailable } from "./shell/Unavailable.tsx";
import { useAppTheme } from "./shell/useAppTheme.ts";
import { useLiveTags } from "./shell/useLiveTags.ts";
import { useRoute } from "./shell/useRoute.ts";
import { useSession } from "./shell/useSession.ts";
import { useToast } from "./shell/useToast.ts";
import { viewScope } from "./shell/viewScope.ts";
import { pageInAddress, type View } from "./shell/views.ts";

/** Pages without anything an engineer could lose when the window moves to another machine. */
const watching: View[] = ["overview", "screens", "trends"];

/** Decides what to show: the sign-in, the pages of the server or one open project. */
export function App() {
  const { route, dashboard, view, fullscreen, ownWindow } = useRoute();
  const { user, setUser, expire, offline } = useSession();
  const { feed, online, events, config, history, unavailable, declare } = useStation(
    dashboard ? null : user,
    expire,
  );
  const standby = useStandby({
    project: managedId,
    user,
    online,
    careful: !!user && canEngineer(user.role) && !fullscreen && !watching.includes(view),
  });
  const [pageId, setPageId] = useState(pageInAddress);
  const [draft, setDraft] = useState<Project["layout"] | null>(null);
  const liveTags = useLiveTags({ user, config, view, pageId, draft, declare });
  const { toast, notify } = useToast();
  const [loginError, setLoginError] = useState("");
  const { theme, themeNames, setTheme } = useAppTheme(config?.project);
  const [lang, setLang] = useState(loadLang);
  useEffect(() => {
    document.documentElement.lang = lang;
    saveLang(lang);
  }, [lang]);
  const projectName = config?.project.name;
  useEffect(() => {
    document.title = `${dashboard ? "Control room" : (projectName ?? managedId ?? "HMI")} · UptimeHMI`;
  }, [dashboard, projectName]);

  const shell: ShellState = {
    area: route.area,
    session: { user },
    liveTags: { values: feed?.values ?? {}, online, scope: liveTags },
    project: {
      id: managedId,
      name: projectName,
      project: config?.project,
      revision: config?.revision,
    },
  };
  const paint = (node: ReactNode) => <ShellProvider value={shell}>{node}</ShellProvider>;
  const brand = <Brand />;
  if (user === null)
    return paint(
      <Login
        dashboard={dashboard}
        error={loginError}
        brand={brand}
        onUser={setUser}
        onError={setLoginError}
      />,
    );

  const signOut = () =>
    void api("logout", {})
      .then(() => {
        forgetRunGrants();
        forgetPages();
        expire();
      })
      .catch((error) => notify(error.message));
  const pickers = (
    <>
      <ThemePicker theme={theme} names={themeNames} onChange={setTheme} />
      <LanguagePicker lang={lang} onChange={setLang} />
    </>
  );
  const account = (
    <AccountActions user={user} lang={lang} dashboard={dashboard} onSignOut={signOut} />
  );
  const actions = (
    <>
      {pickers}
      {account}
    </>
  );
  if (dashboard && user)
    return paint(
      canEngineer(user.role) && !user.projects ? (
        <ServerShell
          user={user}
          lang={lang}
          expire={expire}
          actions={actions}
          onSignOut={signOut}
        />
      ) : (
        <AssignedPanels user={user} brand={brand} actions={actions} />
      ),
    );
  if (user && unavailable && !online)
    return paint(
      <Unavailable user={user} lang={lang} reason={unavailable} brand={brand} actions={actions} />,
    );
  if (!user || !feed || !config)
    return paint(<Empty>{offline ? t(lang, "reconnecting") : "Connecting to UptimeHMI…"}</Empty>);
  const scope = viewScope({
    ...config,
    user,
    lang,
    online,
    fullscreen,
    ownWindow,
    view,
    pageId,
    setPageId,
    setDraft,
    feed,
    events,
    history,
    notify,
    standby,
    pickTheme: setTheme,
  });
  return paint(
    <Station scope={scope} toast={toast} pickers={pickers} actions={account} onSignOut={signOut} />,
  );
}
