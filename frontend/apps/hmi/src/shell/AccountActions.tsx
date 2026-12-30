import { Info, LogIn, LogOut } from "lucide-react";
import type { User } from "@uptimehmi/model/protocol.ts";
import { managedId } from "@uptimehmi/station-client/connection.ts";
import { t, type Lang } from "../i18n.ts";
import { About } from "./About.tsx";

type Props = {
  user: User | undefined;
  lang: Lang;
  dashboard: boolean;
  onSignOut: () => void;
};

/** The About window, and signing in or out. */
export function AccountActions({ user, lang, dashboard, onSignOut }: Props) {
  return (
    <>
      <About className="btn" label={t(lang, "about")}>
        <Info />
      </About>
      {user && !user.local && (
        <button className="btn" onClick={onSignOut} title={t(lang, "signOut")}>
          <LogOut />
          <span className="session-label">{t(lang, "signOut")}</span>
        </button>
      )}
      {/* Without users there is nobody to sign in as. A single station has no user list. */}
      {user?.local && (dashboard || managedId) && (
        <a className="btn" href="/projects#users" title={t(lang, "setUpSignIn")}>
          <LogIn />
          <span className="session-label">{t(lang, "setUpSignIn")}</span>
        </a>
      )}
    </>
  );
}
