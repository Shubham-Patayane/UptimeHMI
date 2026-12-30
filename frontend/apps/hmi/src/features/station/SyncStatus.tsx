import { useEffect, useState } from "react";
import { api } from "@uptimehmi/station-client/connection.ts";
import { stamp } from "@uptimehmi/model/time.ts";

const labels = {
  disabled: "Local only",
  connecting: "Connecting…",
  online: "Connected",
  retrying: "Disconnected · retrying",
  paused: "Paused · still recording",
};

type Status = {
  state: keyof typeof labels;
  stationId: string | null;
  pending: number;
  lastAckAt: number | null;
};

export function SyncStatus() {
  const [status, setStatus] = useState<Status | null>();

  useEffect(() => {
    let disposed = false;
    let timer: number | undefined;
    async function refresh() {
      const next = await api<Status>("sync").catch(() => null);
      if (disposed) return;
      setStatus(next && Object.hasOwn(labels, next.state) ? next : null);
      timer = window.setTimeout(refresh, 5000);
    }
    void refresh();
    return () => {
      disposed = true;
      clearTimeout(timer);
    };
  }, []);

  return (
    <div className="row">
      <h3>Hub sync</h3>
      {status ? (
        <>
          {typeof status.stationId === "string" && (
            <small className="mono">{status.stationId}</small>
          )}
          <span className={status.state === "retrying" ? "danger" : undefined}>
            {labels[status.state]}
          </span>
          {status.state !== "disabled" && (
            <small>
              {Number.isSafeInteger(status.pending) ? status.pending : "—"} pending · Last success:{" "}
              {typeof status.lastAckAt === "number" ? stamp(status.lastAckAt) : "Never"}
            </small>
          )}
        </>
      ) : (
        <small>{status === null ? "Station status unavailable · retrying" : "Checking…"}</small>
      )}
    </div>
  );
}
