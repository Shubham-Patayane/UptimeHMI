import { useEffect, useState } from "react";
import type { Snapshot } from "@uptimehmi/model/protocol.ts";
import { askServer } from "@uptimehmi/station-client/request.ts";

const EVERY = 5000;

/** The screens and values of a running project, read again every few seconds. Undefined until they are there. */
export function useSnapshot(project: string): Snapshot | undefined {
  const [snapshot, setSnapshot] = useState<Snapshot>();
  useEffect(() => {
    let closed = false;
    let timer: number;
    async function read() {
      try {
        const found = await askServer<Snapshot>(`/projects/${project}/api/snapshot`);
        if (!closed) setSnapshot(found);
      } catch {
        // The row says what is wrong with the project; the picture keeps what it showed.
      } finally {
        if (!closed) timer = window.setTimeout(read, EVERY);
      }
    }
    void read();
    return () => {
      closed = true;
      clearTimeout(timer);
    };
  }, [project]);
  return snapshot;
}
