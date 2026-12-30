import { useState } from "react";
import { Cpu, MonitorCheck } from "lucide-react";
import { CardHead } from "../../components/CardHead.tsx";
import { ChooseHost } from "./ChooseHost.tsx";
import { describeHost, serverHost, type useSequenceHost } from "./hosts.ts";
import { HostState } from "./HostState.tsx";

type Props = {
  host: ReturnType<typeof useSequenceHost>;
  canEdit: boolean;
  /** The PLC has put the server in control instead of the PC. */
  replaced?: boolean;
};

/** Which machine runs the project: its sequences and, on a PC, also its alarms, scripts and logging. */
export function MainPc({ host, canEdit, replaced }: Props) {
  const { status, here, serverError, localError } = host;
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const isMain = !!here && here.client === (status?.pending ?? status?.host);

  async function run(work: () => Promise<unknown>, done: string) {
    setBusy(true);
    setMessage("");
    try {
      await work();
      setMessage(done);
    } catch (error) {
      setMessage((error as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="card seq-host" aria-label="Main PC">
      <CardHead icon={Cpu} title="Runs on" count={describeHost(status, here)}>
        {status?.pending && (
          <span className="seq-warning">
            Moving to {status.pendingName} · waits until{" "}
            {status.host === serverHost ? "the server" : status.hostName} confirms no run is active
          </span>
        )}
      </CardHead>
      <div className="seq-host-body">
        {serverError && (
          <p className="seq-warning" role="alert">
            Server unreachable · {serverError}
            {here?.assigned ? " · This PC keeps running the project." : ""}
          </p>
        )}
        <HostState status={status} here={here} replaced={replaced} />
        {localError && !here && host.onThisPc && <p className="seq-warning">{localError}</p>}
        {canEdit && status && here && !isMain && (
          <div>
            <button
              className="btn primary"
              disabled={busy}
              onClick={() => void run(host.runHere, `${here.name} is now the main PC.`)}
            >
              <MonitorCheck /> Make this PC the main PC ({here.name})
            </button>
          </div>
        )}
        {canEdit && status && (status.clients.length > 0 || status.host !== serverHost) && (
          <ChooseHost
            status={status}
            busy={busy}
            assign={(to) =>
              void run(() => host.assign(to), "Saved. It changes as soon as it is safe.")
            }
          />
        )}
        {message && <p role="status">{message}</p>}
      </div>
    </section>
  );
}
