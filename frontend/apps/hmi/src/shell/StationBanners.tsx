import { LockKeyhole, MonitorCheck, ShieldAlert } from "lucide-react";
import { AlarmBanner } from "../features/alarms/AlarmBanner.tsx";
import { managedId } from "@uptimehmi/station-client/connection.ts";
import { MainPcOffer } from "../features/standby/MainPcOffer.tsx";
import { StandbyBanner } from "../features/standby/StandbyBanner.tsx";
import type { ViewScope } from "./viewScope.ts";

/** What an operator must know on every page: no connection, alarms, and who controls the PLC. */
export function StationBanners({ scope }: { scope: ViewScope }) {
  const { online, active, alarms, running, project, feed, plcLock } = scope;
  const { run } = feed;
  const interrupted = feed.takeover?.offer;
  const returning = !interrupted && feed.takeover?.ready;
  const viewSequence = (
    <button
      className="link"
      onClick={() => {
        location.hash = "sequences";
      }}
    >
      View sequence
    </button>
  );
  return (
    <>
      {!online && (
        <div className="banner danger" role="alert">
          Disconnected · showing last known values. Commands disabled.
        </div>
      )}
      <StandbyBanner standby={scope.standby} />
      {managedId && scope.canEdit && online && !scope.fullscreen && active !== "sequences" && (
        <MainPcOffer project={managedId} />
      )}
      {active !== "alarms" && <AlarmBanner active={alarms} />}
      {running && active !== "sequences" && (
        <div className="banner row">
          Sequence running · {project.program.name} · {run.message}
          {viewSequence}
        </div>
      )}
      {plcLock && !running && (
        <div className="banner row" role="status">
          <LockKeyhole />
          {plcLock}
          {viewSequence}
        </div>
      )}
      {interrupted && active !== "sequences" && (
        <div className="banner row" role="status">
          <ShieldAlert />
          The server is in control. {interrupted.name} stopped at step {interrupted.step} and waits
          for a decision.
          {viewSequence}
        </div>
      )}
      {returning && active !== "sequences" && (
        <div className="banner row" role="status">
          <MonitorCheck />
          The client PC is back online. The server is still in control.
          {scope.canOperate && (
            <button
              className="link"
              onClick={() =>
                void scope.send({ kind: "takeover", action: "return" }).catch(() => {
                  // The shell reports rejected commands.
                })
              }
            >
              Give control back
            </button>
          )}
        </div>
      )}
    </>
  );
}
