import type { ReactNode } from "react";
import { FolderOpen, Monitor, Server } from "lucide-react";
import { time } from "@uptimehmi/model/time.ts";
import { managedId } from "@uptimehmi/station-client/connection.ts";
import { t, type Lang } from "../i18n.ts";
import { RailToggle } from "./RailToggle.tsx";
import { ShellTitle } from "./session.tsx";
import { StationState } from "./StationState.tsx";

type Props = {
  lang: Lang;
  online: boolean;
  /** Panels connected to the station, and the station's time. */
  clients: number;
  at: number;
  railOpen: boolean;
  onToggleRail: () => void;
  /** Marks a page whose controls reach the simulator only. */
  simulator: boolean;
  /** Whether this person may open the control room. */
  listed: boolean;
  actions: ReactNode;
};

/** The bar above every engineering page. */
export function TopBar({
  lang,
  online,
  clients,
  at,
  railOpen,
  onToggleRail,
  simulator,
  listed,
  actions,
}: Props) {
  return (
    <header className="top">
      <div className="row">
        <RailToggle open={railOpen} onToggle={onToggleRail} />
        <Server />
        <ShellTitle />
        {simulator && <span className="badge">SIMULATOR</span>}
      </div>
      <StationState online={online} lang={lang} />
      <span className="row clients">
        <Monitor />
        {clients} panel{clients === 1 ? "" : "s"}
      </span>
      <span className="mono">{time(at)}</span>
      {managedId && listed && (
        <a href="/projects#control-room" target="_blank" rel="noreferrer" className="link">
          <FolderOpen />
          {t(lang, "controlRoom")}
        </a>
      )}
      {actions}
    </header>
  );
}
