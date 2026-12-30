import { useEffect, useState } from "react";
import { CardHead } from "../../components/CardHead.tsx";
import { Network, Plug, PlugZap } from "lucide-react";
import { demoEndpoint, sourceEndpoints, type Source, type UaStatus } from "@uptimehmi/model/opc.ts";
import type { Program } from "@uptimehmi/model/program.ts";
import type { Project } from "@uptimehmi/model/protocol.ts";
import type { Layout } from "@uptimehmi/model/screens.ts";
import { api } from "@uptimehmi/station-client/connection.ts";
import { ErrorText } from "../../components/ErrorText.tsx";
import { changeSource } from "./opcProject.ts";
import { PlcAccess } from "./PlcAccess.tsx";
import { PlcList } from "./PlcList.tsx";
import { UaState } from "./UaReadings.tsx";
import { usePlcAccess } from "./usePlcAccess.ts";

type EndpointProps = {
  source: Source;
  layout: Layout;
  program: Program;
  status?: UaStatus;
  at: number;
  online: boolean;
  managed?: string;
  canDecide: boolean;
  connect: (enabled: boolean) => Promise<void>;
  save: (patch: Partial<Project>) => Promise<void>;
};

/** The project's OPC UA connection: all its PLCs, each with its own settings. */
export function Endpoint({
  source,
  status,
  at,
  online,
  connect,
  save,
  layout,
  program,
  managed,
  canDecide,
}: EndpointProps) {
  const [approved, setApproved] = useState<string[]>();
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  // Counts changes to the allowed addresses, so the list is read again.
  const [round, setRound] = useState(0);
  const security = usePlcAccess(managed, () => setRound((n) => n + 1));
  const plcs = sourceEndpoints(source);
  const active = !!status && status.state !== "off";
  const available = online && !!status;
  const refused = approved && plcs.some((url) => !approved.includes(url));

  useEffect(() => {
    let ignore = false;
    if (available) {
      api<string[]>("opc/endpoints")
        .then((list) => {
          if (!ignore) setApproved(list);
        })
        .catch(() => {
          if (!ignore) setApproved([]);
        });
    }
    return () => {
      ignore = true;
    };
  }, [available, round]);

  /** Does one thing at a time; answers whether it worked. */
  async function run(task: () => Promise<void>) {
    setError("");
    setPending(true);
    try {
      await task();
      return true;
    } catch (err) {
      setError((err as Error).message);
      return false;
    } finally {
      setPending(false);
    }
  }

  const writes = source.tags.filter((t) => t.writable).length;
  return (
    <section className="card">
      <CardHead
        icon={Network}
        title="Station source"
        badge={writes ? `HMI WRITES · ${writes}` : "READ ONLY"}
      >
        <UaState status={status} at={at} online={online} />
      </CardHead>
      <div className="file">
        {status ? (
          <div className="row plc-connect">
            <button
              className={active ? "btn" : "btn primary"}
              disabled={pending || (!active && (!approved || refused))}
              onClick={() => void run(() => connect(!active))}
            >
              {active ? <PlugZap /> : <Plug />}
              {active ? "Disconnect" : "Connect"}
            </button>
            <span className={status.state === "retrying" ? "danger" : ""}>{status.message}</span>
            {!active && <small>Connect manually after startup or import.</small>}
          </div>
        ) : (
          <span className="danger">
            This station does not report OPC UA status. Check the server version.
          </span>
        )}
        {refused && (
          <span className="danger">
            {managed
              ? "One address is not allowed yet. An administrator can allow it in the settings of that PLC."
              : "Endpoint not approved or list unavailable. Check the station configuration."}
          </span>
        )}
        <ErrorText>{error || security.error}</ErrorText>
        <PlcList
          source={source}
          status={status}
          approved={approved}
          security={managed ? security : undefined}
          canDecide={canDecide}
          busy={pending || !available}
          active={active}
          change={(next) => run(() => save(changeSource(layout, source, next, program)))}
        />
        {managed && (
          <PlcAccess project={managed} plcs={plcs} canDecide={canDecide} security={security} />
        )}
        <details open={!active && !source.tags.length}>
          <summary>Set up a PLC or try the demo</summary>
          <p>
            No PLC at hand? In the UptimeHMI start window on the server PC, start{" "}
            <b>Heating plant</b>. Its address is <code>{demoEndpoint}</code>, and a new project
            already uses it. Select <b>Connect</b>, browse Objects, add a variable, then generate an
            operator page.
          </p>
          {managed ? (
            <p>
              For your own PLC, select <b>Add PLC</b> and enter its address. An administrator allows
              it that way. In its settings, select <b>Test connection</b>, check the certificate the
              PLC shows and set the sign-in if it asks for a user name. Then select <b>Connect</b>.
            </p>
          ) : (
            <p>
              For your own server, set <code>UPTIME_HMI_OPC_ENDPOINTS</code> to a comma-separated
              list of exact URLs and restart the station. Use only on a trusted network.
            </p>
          )}
          <p>
            Mappings are read-only until you tick <b>Allow writes from HMI</b>. Operators can then
            write that node from toggles, setpoints, sliders, buttons, dropdowns, steppers and the
            tag monitor. Each write is range-checked, audited and sent only while connected; the PLC
            must also permit writes for this station. Sequence and event script Write steps and
            presets can also write it.
          </p>
        </details>
      </div>
    </section>
  );
}
