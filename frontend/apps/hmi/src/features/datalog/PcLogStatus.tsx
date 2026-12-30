import { HardDriveDownload } from "lucide-react";
import { CardHead } from "../../components/CardHead.tsx";
import { stamp } from "@uptimehmi/model/time.ts";
import { describeState, type LoggerStatus, syncPlans } from "./logging.ts";

/** What this PC has logged so far, how often its sources change and how its sync is doing. */
export function PcLogStatus({ status }: { status: LoggerStatus }) {
  const sync = status.sync;
  const plan =
    sync &&
    (syncPlans.find(([minutes]) => minutes === sync.every)?.[1] ?? "Continuously").toLowerCase();

  return (
    <section className="card">
      <CardHead icon={HardDriveDownload} title="This PC" count={status.client}>
        <span className={status.state === "error" || status.state === "denied" ? "danger" : ""}>
          {describeState(status)}
        </span>
      </CardHead>
      <div className="setting">
        <div>
          Rows written<small>{status.file ?? "No CSV file yet"}</small>
        </div>
        <strong className="mono">{status.rows}</strong>
      </div>
      <div className="setting">
        <div>
          Last row<small>Cells left empty had no new reading</small>
        </div>
        <span className="mono">
          {status.lastRow ? stamp(status.lastRow) : "—"} · {status.blank} empty
        </span>
      </div>
      {status.sources && (
        <div className="setting">
          <div>
            Source rates
            <small>
              {status.config?.source === "plc"
                ? "Read by this PC straight from the PLC"
                : "Simulator signals change on the station tick"}
            </small>
          </div>
          <span className="mono">
            {status.config?.source === "plc" ? "" : `Simulator ${status.sources.simulator} Hz · `}
            OPC UA {status.sources.opc ?? "—"} reads/s
          </span>
        </div>
      )}
      {sync && (
        <div className="setting">
          <div>
            Server sync · {plan}
            <small>
              {sync.error ??
                `${sync.pending} batches waiting${sync.next ? ` · next ${stamp(sync.next)}` : ""}`}
            </small>
          </div>
          <span>{sync.state}</span>
        </div>
      )}
    </section>
  );
}
