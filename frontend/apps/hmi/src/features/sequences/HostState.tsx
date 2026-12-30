import { stamp } from "@uptimehmi/model/time.ts";
import { type HostStatus, type LocalHost, serverHost } from "./hosts.ts";

type Props = {
  status: HostStatus | undefined;
  here: LocalHost | undefined;
  /** The PLC has put the server in control instead of the PC. */
  replaced?: boolean;
};

/** How the main PC is doing, seen from this window. */
export function HostState({ status, here, replaced }: Props) {
  if (here?.assigned)
    return (
      <>
        <p>
          PLC session {here.opc.state} · server {here.server.state}
          {here.journalPending > 0 &&
            ` · ${here.journalPending} activity entries waiting for the server`}
          {here.problem && <span className="seq-warning"> · {here.problem}</span>}
        </p>
        {here.stationProblem && (
          <p className="seq-warning">
            Its own screens, alarms and scripts are not ready · {here.stationProblem}
          </p>
        )}
      </>
    );
  if (!status) return null;
  if (status.host === serverHost)
    return (
      <p className="seq-hint">
        With a main PC beside the machine, the project keeps running there when the server is off,
        and the server steps in when that PC is off.
        {!here && " To set one up, open this project in the UptimeHMI client app on that PC."}
      </p>
    );
  const since = status.lastSeen ? stamp(status.lastSeen) : null;
  return (
    <p>
      {status.online
        ? `Connected · last report ${since ?? "—"}`
        : `Offline since ${since ?? "it last connected"}.${replaced ? "" : " It keeps running on its own; Stop it on that PC."}`}
      {status.opc && ` · PLC ${status.opc}`}
    </p>
  );
}
