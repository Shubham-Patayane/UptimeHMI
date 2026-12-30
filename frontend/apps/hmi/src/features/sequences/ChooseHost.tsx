import { useState } from "react";
import { type HostStatus, serverHost } from "./hosts.ts";

type Props = { status: HostStatus; busy: boolean; assign: (host: string) => void };

/** Picks the machine that runs the project: the server or a PC it already knows. */
export function ChooseHost({ status, busy, assign }: Props) {
  const [choice, setChoice] = useState("");
  const target = choice || status.pending || status.host;
  return (
    <div className="seq-host-assign">
      <label>
        Main PC
        <select value={target} disabled={busy} onChange={(e) => setChoice(e.target.value)}>
          <option value={serverHost}>None, the server runs the project</option>
          {status.clients.map((pc) => (
            <option key={pc.id} value={pc.id}>
              {pc.name}
              {pc.online ? "" : " (offline)"}
            </option>
          ))}
        </select>
      </label>
      <button
        className="btn"
        disabled={busy || target === (status.pending ?? status.host)}
        onClick={() => assign(target)}
      >
        Change
      </button>
    </div>
  );
}
