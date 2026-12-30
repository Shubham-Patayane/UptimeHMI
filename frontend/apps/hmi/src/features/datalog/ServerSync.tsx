import { RefreshCw } from "lucide-react";
import { CardHead } from "../../components/CardHead.tsx";
import { stamp } from "@uptimehmi/model/time.ts";
import { CheckRow } from "./CheckRow.tsx";
import { type ServerLogging, syncPlans } from "./logging.ts";

type Props = {
  state: ServerLogging;
  engineer: boolean;
  busy: boolean;
  /** Sends one change to the server and says when it is done. */
  act: (path: string, body: unknown, done: string) => Promise<void>;
};

/** When client PCs send their logged data to the server, and which PCs have checked in. */
export function ServerSync({ state, engineer, busy, act }: Props) {
  return (
    <section className="card">
      <CardHead icon={RefreshCw} title="Server sync">
        {state.request > 0 && <small>Last sync request {stamp(state.request)}</small>}
      </CardHead>
      <fieldset className="datalog-form" disabled={!engineer || busy}>
        <label className="row">
          PCs send logged data
          <select
            value={state.every}
            onChange={(e) =>
              void act("schedule", { every: Number(e.target.value) }, "Sync schedule saved.")
            }
          >
            {syncPlans.map(([minutes, label]) => (
              <option key={minutes} value={minutes}>
                {label}
              </option>
            ))}
          </select>
          <button
            type="button"
            className="btn"
            onClick={() => void act("sync-now", {}, "PCs send their data within 15 seconds.")}
          >
            Sync now
          </button>
        </label>
        <small>
          Applies to PCs with “Also send logged data to the server” on. Data waits safely on each PC
          until sent.
        </small>
        <CheckRow
          checked={state.cover}
          onChange={(checked) =>
            void act("fill-in", { cover: checked }, "Saved. This applies now.")
          }
        >
          Log on the server while a PC that should be logging is gone
        </CheckRow>
        <small>
          Files go to the project’s <code>datalog-cover</code> folder on the server until the PC
          logs again.
        </small>
        {!engineer && (
          <small className="danger">Engineer access is required to change the sync plan.</small>
        )}
      </fieldset>
      {state.clients.length === 0 && (
        <p className="datalog-note">
          No PC has checked in for this project since the server started.
        </p>
      )}
      {state.clients.map((client) => (
        <div key={client.client} className="setting">
          <div>
            {client.client}
            <small>Last contact {stamp(client.seen)}</small>
          </div>
          <span className="mono">
            {client.pending} batches waiting · last upload{" "}
            {client.synced ? stamp(client.synced) : "—"}
          </span>
        </div>
      ))}
    </section>
  );
}
