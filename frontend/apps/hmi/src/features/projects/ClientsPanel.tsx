import { MonitorSmartphone } from "lucide-react";
import type { ClientJob } from "@uptimehmi/model/managed.ts";
import { stamp } from "@uptimehmi/model/time.ts";
import { ErrorText } from "../../components/ErrorText.tsx";
import { clientState, loggingText, sequencesText } from "./clientTexts.ts";
import type { useClients } from "./useClients.ts";

/** The client PCs of this server. Nothing is shown until a PC logs data or is paired for sequences. */
export function ClientsPanel({ clients, error, forget }: ReturnType<typeof useClients>) {
  if (!clients.length) return null;
  const lost = clients.filter((client) => !client.online).length;
  return (
    <section className="card users-panel" aria-labelledby="clients-title">
      <div className="row users-head">
        <h2 id="clients-title" className="row">
          <MonitorSmartphone />
          Client PCs
        </h2>
        <p>
          {clients.length - lost} connected{lost > 0 && ` · ${lost} lost`}
        </p>
      </div>
      <ErrorText as="div">{error}</ErrorText>
      <div className="users-scroll" role="region" aria-label="Client PCs" tabIndex={0}>
        <table className="users-table">
          <thead>
            <tr>
              <th>PC</th>
              <th>State</th>
              <th>Last contact</th>
              <th>Project</th>
              <th>Data logging</th>
              <th>Sequences</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {clients.flatMap((client) => {
              const state = clientState(client);
              const rows: (ClientJob | null)[] = client.projects.length ? client.projects : [null];
              return rows.map((job, index) => (
                <tr key={`${client.id} ${job?.id ?? ""}`}>
                  <td>{index === 0 && client.name}</td>
                  <td>
                    {index === 0 && (
                      <span className={`role-badge ${state.className}`}>{state.label}</span>
                    )}
                  </td>
                  <td>{index === 0 && (client.seen ? stamp(client.seen) : "—")}</td>
                  <td>{job?.name ?? "—"}</td>
                  <td>{job ? loggingText(job, client.online) : "—"}</td>
                  <td>{job ? sequencesText(job) : "—"}</td>
                  <td>
                    {job?.logging?.enabled && !client.online && (
                      <button
                        className="btn"
                        aria-label={`Stop covering ${client.name} in ${job.name}`}
                        onClick={() => void forget(client, job)}
                      >
                        Stop covering
                      </button>
                    )}
                  </td>
                </tr>
              ));
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}
