/** Reaches the UptimeHMI client app on this PC. It answers over loopback only, to its own windows. */
import { answerOf } from "@uptimehmi/station-client/request.ts";

export type ClientAppAddress = { port: number; token: string };
const storageKey = "uptimehmi-logger";

/**
 * Splits what the client app and `standby` add to an address out of a location hash, keeping the
 * view part: `logger=<port>.<token>` reaches the client app, `go-on=<key>` signs in on its screens.
 */
export function takeLaunchParts(hash: string): {
  hash: string;
  address?: ClientAppAddress;
  goOn?: string;
} {
  let address: ClientAppAddress | undefined;
  let goOn: string | undefined;
  const rest = hash
    .replace(/^#/, "")
    .split("&")
    .filter((part) => {
      if (part.startsWith("go-on=")) {
        goOn = part.slice("go-on=".length);
        return false;
      }
      if (!part.startsWith("logger=")) return part !== "";
      const match = /^logger=(\d{1,5})\.([\w-]{16,128})$/.exec(part);
      const port = Number(match?.[1]);
      if (match && port >= 1 && port <= 65535) address = { port, token: match[2] };
      return false;
    });
  return { hash: rest.join("&"), address, goOn };
}

/** The part of a page's hash that lets it reach the client app too. */
export const launchPart = ({ port, token }: ClientAppAddress) => `logger=${port}.${token}`;

/**
 * Keeps the client app's address from the URL and removes it from the address bar. Returns the key
 * that signs in on this PC's own screens, when the page was opened with one.
 */
export function rememberLaunch(): string | undefined {
  if (!/(^#|&)(logger|go-on)=/.test(location.hash)) return undefined;
  const { hash, address, goOn } = takeLaunchParts(location.hash);
  if (address) localStorage.setItem(storageKey, JSON.stringify(address));
  history.replaceState(null, "", `${location.pathname}${location.search}${hash ? `#${hash}` : ""}`);
  return goOn;
}

export function savedClientApp(): ClientAppAddress | null {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey) ?? "null");
    return typeof saved?.port === "number" && typeof saved?.token === "string" ? saved : null;
  } catch {
    return null;
  }
}

export class ClientAppUnreachable extends Error {}

/** Asks the UptimeHMI client app on this PC, which answers over loopback only. */
export async function askClientApp<T>(
  address: ClientAppAddress,
  path: string,
  { method, body, timeout = 10000 }: { method?: string; body?: unknown; timeout?: number } = {},
): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`http://127.0.0.1:${address.port}${path}`, {
      method: method ?? (body === undefined ? "GET" : "PUT"),
      headers: {
        Authorization: `Bearer ${address.token}`,
        ...(body !== undefined && { "Content-Type": "application/json" }),
      },
      ...(body !== undefined && { body: JSON.stringify(body) }),
      signal: AbortSignal.timeout(timeout),
    });
  } catch {
    throw new ClientAppUnreachable(
      "The UptimeHMI app is not connected on this PC, or the browser blocks access to it.",
    );
  }
  if (response.status === 401)
    throw new ClientAppUnreachable(
      "This page was opened by an earlier run of the client app. Select Open screens in the app.",
    );
  return answerOf(response, "The client app refused the request");
}
