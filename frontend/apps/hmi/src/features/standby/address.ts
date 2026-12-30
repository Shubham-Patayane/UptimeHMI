/** Moving the window between the server's pages and the pages of the client app on this PC. */
import { type ClientAppAddress, launchPart, savedClientApp } from "../../clientApp.ts";

/** This PC's own pages, and the key that signs this person in there. */
export type OwnPages = { address: string; key: string };
type Kept = OwnPages & { project: string; user: string; at: number };

const storageKey = "uptimehmi-own-pages";

export function keptPages(project: string, user: string): Kept | null {
  try {
    const kept = JSON.parse(sessionStorage.getItem(storageKey) ?? "null") as Kept | null;
    return kept?.project === project && kept.user === user ? kept : null;
  } catch {
    return null;
  }
}

export const keepPages = (kept: Kept) => sessionStorage.setItem(storageKey, JSON.stringify(kept));

/** Signing out: the next person at this window signs in for themselves. */
export const forgetPages = () => sessionStorage.removeItem(storageKey);

/** The same page of a project at another address. */
export function pageAt(
  origin: string,
  project: string,
  view: string,
  app: ClientAppAddress | null,
  key?: string,
): string {
  const parts = [view, key && `go-on=${key}`, app && launchPart(app)].filter(Boolean);
  return `${origin}/projects/${project}/#${parts.join("&")}`;
}

export const moveTo = (origin: string, project: string, key?: string) =>
  location.assign(pageAt(origin, project, location.hash.slice(1), savedClientApp(), key));

/** Signs in on this PC's own pages with the key the window brought along; without one, or with an
 * old one, the page asks for a password. */
export async function goOnHere(key: string | undefined): Promise<void> {
  if (!key) return;
  await fetch("/api/go-on", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ key }),
    signal: AbortSignal.timeout(10000),
  }).catch(() => undefined);
}
