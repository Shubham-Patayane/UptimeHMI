import { useEffect, useState } from "react";
import type { User } from "@uptimehmi/model/protocol.ts";
import { askServer } from "@uptimehmi/station-client/request.ts";
import { type ClientAppAddress, savedClientApp } from "../../clientApp.ts";
import { local, type LocalHost } from "../sequences/hosts.ts";
import { keepPages, keptPages, moveTo, type OwnPages } from "./address.ts";

const checkEvery = 15_000;
const renewAfter = 3600_000;
/** A server that restarts or a cable that is loose for a moment is not worth moving for. */
const silentFor = 5_000;

/** Gets a key for this PC's own pages while the server can still say who this is. */
async function prepare(app: ClientAppAddress, project: string, user: string) {
  const kept = keptPages(project, user);
  if (kept && Date.now() - kept.at < renewAfter) return;
  const here = await local<LocalHost>(app, "GET", "status", project);
  if (!here.screens) return;
  const ticket = await askServer(`/api/sequence-hosts/${project}/visit`, { client: here.client });
  const pages = await local<OwnPages>(app, "POST", "visit", project, ticket);
  keepPages({ ...pages, project, user, at: Date.now() });
}

type Options = {
  project: string | undefined;
  user: User | null | undefined;
  online: boolean;
  /** Something on this page may not be saved yet, so only a click leaves it. */
  careful: boolean;
};

/**
 * When the server stops answering, this window goes on with the pages of the client app on this PC.
 * Returns a function to move there by hand while the window waits for that.
 */
export function useOwnPages({ project, user, online, careful }: Options): (() => void) | undefined {
  const [app] = useState(savedClientApp);
  const [ready, setReady] = useState(false);
  const name = user && !user.thisPc ? user.name : undefined;

  useEffect(() => {
    if (!app || !project || !name || !online) return;
    const attempt = () =>
      void prepare(app, project, name).catch(() => {
        /* This PC does not run the project, or its app is closed. */
      });
    attempt();
    const timer = window.setInterval(attempt, checkEvery);
    return () => clearInterval(timer);
  }, [app, project, name, online]);

  useEffect(() => {
    if (!app || !project || !name || online) return;
    const check = () =>
      void local<LocalHost>(app, "GET", "status", project)
        .then((here) => setReady(!!here.screens && here.server.state !== "online"))
        .catch(() => setReady(false));
    let timer = window.setTimeout(() => {
      check();
      timer = window.setInterval(check, 2000);
    }, silentFor);
    return () => {
      clearTimeout(timer);
      clearInterval(timer);
      setReady(false);
    };
  }, [app, project, name, online]);

  const pages = ready && project && name ? keptPages(project, name) : null;
  const target = pages?.address;
  const key = pages?.key;
  useEffect(() => {
    if (target && project && !careful) moveTo(target, project, key);
  }, [target, key, project, careful]);
  return target && project ? () => moveTo(target, project, key) : undefined;
}
