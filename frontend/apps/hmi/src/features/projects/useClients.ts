import { useEffect, useState } from "react";
import type { ClientJob, ClientPc } from "@uptimehmi/model/managed.ts";
import { api, SignedOut } from "@uptimehmi/station-client/connection.ts";

/** The client PCs of this server, read again every few seconds. */
export function useClients(expire: () => void) {
  const [clients, setClients] = useState<ClientPc[]>([]);
  const [error, setError] = useState("");

  useEffect(() => {
    let closed = false;
    let timer: number;
    async function poll() {
      try {
        const next = await api<ClientPc[]>("clients");
        if (closed) return;
        setClients(next);
        setError("");
      } catch (e) {
        if (closed) return;
        if (e instanceof SignedOut) return expire();
        setError((e as Error).message);
      }
      timer = window.setTimeout(poll, 3000);
    }
    void poll();
    return () => {
      closed = true;
      clearTimeout(timer);
    };
  }, [expire]);

  /** Ends what the server does in place of a PC that will not come back. */
  async function forget(client: ClientPc, job: ClientJob) {
    if (
      !confirm(
        `Stop logging ${job.name} for ${client.name}? Do this only when the PC will not come back. Files logged so far are kept.`,
      )
    )
      return;
    try {
      setClients(await api<ClientPc[]>("clients/forget", { project: job.id, client: client.id }));
    } catch (e) {
      if (e instanceof SignedOut) expire();
      else setError((e as Error).message);
    }
  }

  return { clients, error, forget };
}
