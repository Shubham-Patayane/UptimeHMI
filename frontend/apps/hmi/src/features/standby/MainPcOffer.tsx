import { useEffect, useState } from "react";
import { MonitorCheck } from "lucide-react";
import { askServer } from "@uptimehmi/station-client/request.ts";
import { savedClientApp } from "../../clientApp.ts";
import { type HostStatus, serverHost } from "../sequences/hosts.ts";

const declined = (project: string) => `uptimehmi-main-pc-declined:${project}`;

/** Tells an engineer at a client PC, once, that this PC could run the project by itself. */
export function MainPcOffer({ project }: { project: string }) {
  const [offered, setOffered] = useState(false);
  useEffect(() => {
    if (!savedClientApp() || localStorage.getItem(declined(project))) return;
    askServer<HostStatus>(`/api/sequence-hosts/${project}`)
      .then((status) => setOffered(status.host === serverHost && !status.pending))
      .catch(() => {
        /* The next page load asks again. */
      });
  }, [project]);
  if (!offered) return null;
  return (
    <div className="banner row" role="status">
      <MonitorCheck />
      This PC can run the project by itself and keep going when the server is off.
      <button
        className="link"
        onClick={() => {
          location.hash = "sequences";
        }}
      >
        Set up the main PC
      </button>
      <button
        className="link"
        onClick={() => {
          localStorage.setItem(declined(project), "1");
          setOffered(false);
        }}
      >
        Not on this PC
      </button>
    </div>
  );
}
