/** Sequence hosts: which machine runs this project's sequences, and the controls that reach it. */
import { useCallback, useEffect, useState } from "react";
import type { UaStatus } from "@uptimehmi/model/opc.ts";
import type { RunState } from "@uptimehmi/model/program.ts";
import { askServer } from "@uptimehmi/station-client/request.ts";
import {
  askClientApp,
  type ClientAppAddress,
  ClientAppUnreachable,
  savedClientApp,
} from "../../clientApp.ts";

export const serverHost = "server";
export type PairedPc = { id: string; name: string; online: boolean };
/** What the projects server knows. For a PC host, `run` is the PC's last report. */
export type HostStatus = {
  host: string;
  hostName: string;
  pending: string | null;
  pendingName: string;
  online: boolean;
  lastSeen: number | null;
  run: RunState | null;
  runId: string;
  opc: string | null;
  stopping: boolean;
  clients: PairedPc[];
};
export type HostEntry = {
  at: number;
  actor: string;
  action: string;
  detail: string;
  sent: boolean;
};
/** What the UptimeHMI client app on this PC reports over loopback, even without the server. */
export type LocalHost = {
  client: string;
  name: string;
  paired: boolean;
  server: { state: string; error: string | null; lastSync: number | null };
  assigned: boolean;
  host: boolean;
  releasing: boolean;
  problem: string | null;
  sequence: string | null;
  run: RunState;
  runId: string;
  opc: UaStatus;
  /** This PC's own pages of the project, null while the project does not run here. */
  screens: string | null;
  /** Why the project does not run here as it should, or "". */
  stationProblem: string;
  journalPending: number;
  entries: HostEntry[];
};

const grantPrefix = "uptimehmi-run-grant:";
const grantKey = (project: string) => `${grantPrefix}${project}`;

/** Signing out: the next person at this window needs grants of their own. */
export function forgetRunGrants() {
  for (const key of Object.keys(sessionStorage))
    if (key.startsWith(grantPrefix)) sessionStorage.removeItem(key);
}

export const local = <T>(
  address: ClientAppAddress,
  method: "GET" | "POST" | "PUT",
  path: string,
  project: string,
  body?: unknown,
) =>
  askClientApp<T>(address, `/sequences/${path}?project=${project}`, {
    method,
    body,
    timeout: 15000,
  });

/**
 * The operator's run grant for this PC. Requested from the server while it answers and kept for this
 * window, so a start still works offline: the client app then accepts it if it confirmed it recently.
 */
async function runGrant(project: string, client: string): Promise<string> {
  try {
    const { token } = await askServer<{ token: string }>(`/api/sequence-hosts/${project}/grants`, {
      client,
    });
    sessionStorage.setItem(grantKey(project), token);
    return token;
  } catch (error) {
    const kept = sessionStorage.getItem(grantKey(project));
    if (kept) return kept;
    throw error;
  }
}

/** Stops the run on this PC at once with the grant this window holds; the server is only asked for a
 * new one when the client app does not accept it. */
export async function stopOnThisPc(address: ClientAppAddress, project: string, client: string) {
  const kept = sessionStorage.getItem(grantKey(project));
  if (kept) {
    try {
      return await local(address, "POST", "stop", project, { grant: kept });
    } catch (error) {
      if (error instanceof ClientAppUnreachable) throw error;
    }
  }
  return local(address, "POST", "stop", project, { grant: await runGrant(project, client) });
}

export function describeHost(status: HostStatus | undefined, here: LocalHost | undefined): string {
  if (here?.assigned) {
    if (here.releasing) return `${here.name} (this PC) · handing over once no run is active`;
    return `${here.name} (this PC)`;
  }
  if (!status) return "Unknown · server unreachable";
  if (status.host === serverHost) return "This server";
  return `${status.hostName} · ${status.online ? "online" : "offline"}`;
}

export function useSequenceHost(project: string | undefined, canOperate: boolean) {
  const [address] = useState(savedClientApp);
  const [status, setStatus] = useState<HostStatus>();
  const [here, setHere] = useState<LocalHost>();
  const [serverError, setServerError] = useState("");
  const [localError, setLocalError] = useState("");

  const refresh = useCallback(async () => {
    if (!project) return;
    await Promise.all([
      askServer<HostStatus>(`/api/sequence-hosts/${project}`)
        .then((next) => {
          setStatus(next);
          setServerError("");
        })
        .catch((error) => setServerError((error as Error).message)),
      address &&
        local<LocalHost>(address, "GET", "status", project)
          .then((next) => {
            setHere(next);
            setLocalError("");
          })
          .catch((error) => {
            setHere(undefined);
            setLocalError((error as Error).message);
          }),
    ]);
  }, [project, address]);

  useEffect(() => {
    void refresh();
    const timer = window.setInterval(() => void refresh(), 2000);
    return () => clearInterval(timer);
  }, [refresh]);

  // Confirm the operator with this PC while the server answers, so a start works later without it.
  const client = here?.assigned && here.paired ? here.client : null;
  useEffect(() => {
    if (!project || !address || !client || !canOperate) return;
    runGrant(project, client)
      .then((grant) => local(address, "POST", "authorize", project, { grant }))
      .catch(() => {
        /* Shown when the operator presses Start. */
      });
  }, [project, address, client, canOperate]);

  const remote = status ? status.host !== serverHost : !!here?.assigned;
  const onThisPc = !!here?.assigned;
  const run = onThisPc ? here!.run : (status?.run ?? null);

  async function act<T>(work: () => Promise<T>): Promise<T> {
    try {
      return await work();
    } finally {
      void refresh();
    }
  }

  return {
    status,
    here,
    serverError,
    localError,
    remote,
    onThisPc,
    run,
    refresh,
    start: () =>
      act(async () => {
        if (!project || !address || !here)
          throw new Error("Start runs on the PC that hosts the sequences");
        await local(address, "POST", "start", project, {
          grant: await runGrant(project, here.client),
        });
      }),
    stop: () =>
      act(async () => {
        if (!project) return;
        if (onThisPc && address && here) {
          await stopOnThisPc(address, project, here.client);
        } else {
          await askServer(`/api/sequence-hosts/${project}/stop`, {});
        }
      }),
    assign: (host: string) =>
      act(() =>
        askServer<HostStatus>(`/api/sequence-hosts/${project}/assign`, { host }).then(setStatus),
      ),
    /** Has the project run on this PC: pairs it with the server first when needed. */
    runHere: () =>
      act(async () => {
        if (!address || !here || !project)
          throw new Error("Open this page from the UptimeHMI client app on that PC");
        if (!here.paired) {
          const { token } = await askServer<{ token: string }>("/api/sequence-hosts/clients", {
            client: here.client,
            name: here.name,
          });
          await local(address, "PUT", "pair", project, { token });
        }
        setStatus(
          await askServer<HostStatus>(`/api/sequence-hosts/${project}/assign`, {
            host: here.client,
          }),
        );
      }),
  };
}
