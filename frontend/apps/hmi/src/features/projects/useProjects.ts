import { useEffect, useRef, useState } from "react";
import type { ManagedProject, ProjectAction } from "@uptimehmi/model/managed.ts";
import { api, SignedOut } from "@uptimehmi/station-client/connection.ts";

/** The projects of this server, read again every few seconds, and the actions on them. */
export function useProjects(expire: () => void) {
  const [items, setItems] = useState<ManagedProject[]>();
  const [pending, setPending] = useState(false);
  /** Why the list could not be read, and why the last action was refused. */
  const [failure, setFailure] = useState("");
  const [error, setError] = useState("");
  const generation = useRef(0);
  useEffect(() => {
    let closed = false;
    let timer: number;
    async function refresh() {
      const current = generation.current;
      try {
        const list = await api<ManagedProject[]>("projects");
        if (closed || current !== generation.current) return;
        setItems(list);
        setFailure("");
      } catch (e) {
        if (closed) return;
        if (e instanceof SignedOut) return expire();
        setFailure((e as Error).message);
      } finally {
        if (!closed) timer = window.setTimeout(refresh, 2500);
      }
    }
    void refresh();
    return () => {
      closed = true;
      clearTimeout(timer);
    };
  }, [expire]);

  /** Sends one action; answers whether the server accepted it. */
  async function act(command: ProjectAction): Promise<boolean> {
    setPending(true);
    setError("");
    try {
      const result = await api<ManagedProject>("projects", command);
      generation.current++;
      setItems((old) => [
        ...(old ?? []).filter((p) => p.id !== result.id),
        ...(command.action === "delete" ? [] : [result]),
      ]);
      return true;
    } catch (e) {
      if (e instanceof SignedOut) expire();
      else setError((e as Error).message);
      return false;
    } finally {
      setPending(false);
    }
  }

  const disabled = !items || !!failure || pending;
  return { items, pending, disabled, failure, error, clearError: () => setError(""), act };
}

export type ProjectList = ReturnType<typeof useProjects>;
