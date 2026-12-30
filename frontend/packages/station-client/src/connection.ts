import { useCallback, useEffect, useRef, useState } from "react";
import {
  applyFeed,
  type Config,
  type Events,
  type Feed,
  type FeedFrame,
  type User,
} from "@uptimehmi/model/protocol.ts";
import type { Sample } from "@uptimehmi/model/records.ts";
import { projectIdFromPath, stationBaseFromPath } from "./route.ts";

export class SignedOut extends Error {}

export const managedId = projectIdFromPath(location.pathname);
export const stationBase = stationBaseFromPath(location.pathname);

export async function api<T>(path: string, body?: unknown, method?: "DELETE"): Promise<T> {
  const base = ["login", "logout", "me"].includes(path) ? "" : stationBase;
  const response = await fetch(`${base}/api/${path}`, {
    signal: AbortSignal.timeout(path === "custom-widgets" && body !== undefined ? 30000 : 10000),
    ...(body !== undefined && {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
    ...(method && { method }),
  });
  if (response.status === 401)
    throw new SignedOut("Sign in required. Check your username and password.");
  const data = await response.json();
  if (!response.ok) throw new Error(typeof data === "string" ? data : "Request failed");
  return data;
}

const scopeKey = (tags: readonly string[] | null) => tags && tags.join("\n");

export function useStation(user: User | null | undefined, expire: () => void) {
  const [feed, setFeed] = useState<Feed>();
  const [config, setConfig] = useState<Config>();
  const [events, setEvents] = useState<Events>({ alarms: [], entries: [] });
  const [history, setHistory] = useState<Sample[]>([]);
  const [online, setOnline] = useState(false);
  const [unavailable, setUnavailable] = useState("");
  // A new stream starts with every value; the tags the visible screen needs are declared again on each one.
  const scope = useRef<{ id: string; tags: readonly string[] | null }>({ id: "", tags: null });
  const live = useRef<WebSocket | null>(null);
  // The event stream and the socket are separate panels to the station, so each is told on its own.
  const scopeStream = useCallback(() => {
    const { id, tags } = scope.current;
    if (id)
      void api("stream/scope", { stream: id, tags }).catch(() => {
        /* The next stream declares it again. */
      });
  }, []);
  const scopeSocket = useCallback(() => {
    if (live.current?.readyState === WebSocket.OPEN)
      live.current.send(JSON.stringify({ kind: "scope", tags: scope.current.tags }));
  }, []);
  /** Limits the live feed to `tags`, or every value with null. */
  const declare = useCallback(
    (tags: readonly string[] | null) => {
      if (scopeKey(tags) === scopeKey(scope.current.tags)) return;
      scope.current.tags = tags;
      scopeStream();
      scopeSocket();
    },
    [scopeStream, scopeSocket],
  );

  useEffect(() => {
    if (!user) {
      setOnline(false);
      setFeed(undefined);
      setConfig(undefined);
      setHistory([]);
      setUnavailable("");
      return;
    }
    let lastFrame = 0;
    let disposed = false;
    const stream = new EventSource(`${stationBase}/api/stream`);
    const proto = location.protocol === "https:" ? "wss" : "ws";
    try {
      const socket = new WebSocket(`${proto}://${location.host}${stationBase}/api/live`);
      live.current = socket;
      socket.onmessage = (event) => {
        if (disposed) return;
        const message = JSON.parse(String(event.data)) as { event: string; data: unknown };
        if (message.event === "stream") {
          if (scope.current.tags) scopeSocket();
        } else if (message.event === "config") setConfig(message.data as Config);
        else if (message.event === "events") setEvents(message.data as Events);
        else if (message.event === "feed") {
          lastFrame = Date.now();
          setFeed((old) => applyFeed(old, message.data as FeedFrame));
          setUnavailable("");
          setOnline(true);
        } else if (message.event === "expired") expire();
      };
    } catch {
      live.current = null;
    }
    stream.onopen = () => {
      api<Sample[]>("history")
        .then((rows) => {
          if (disposed) return;
          const end = rows.at(-1)?.at ?? 0;
          setHistory((old) => rows.concat(old.filter((s) => s.at > end)).slice(-3600));
        })
        .catch(() => {
          /* New samples still arrive with the stream. */
        });
    };
    stream.addEventListener("stream", (e) => {
      scope.current.id = JSON.parse(e.data).id;
      if (scope.current.tags) scopeStream();
    });
    stream.addEventListener("config", (e) => setConfig(JSON.parse(e.data)));
    stream.addEventListener("events", (e) => setEvents(JSON.parse(e.data)));
    stream.addEventListener("sample", (e) => {
      const next: Sample = JSON.parse(e.data);
      setHistory((old) => ((old.at(-1)?.at ?? 0) >= next.at ? old : [...old.slice(-3599), next]));
    });
    stream.addEventListener("feed", (e) => {
      lastFrame = Date.now();
      const frame: FeedFrame = JSON.parse(e.data);
      setFeed((old) => applyFeed(old, frame));
      setUnavailable("");
      setOnline(true);
    });
    stream.addEventListener("stopped", () => {
      setOnline(false);
      setUnavailable("Project stopped. Waiting for the server engineer to start it…");
    });
    stream.addEventListener("expired", expire);
    stream.onerror = () => {
      setOnline(false);
      if (stream.readyState !== EventSource.CLOSED) return;
      if (!managedId) return expire();
      void api("sync").catch((error) => {
        if (disposed) return;
        if (error instanceof SignedOut) expire();
        else setUnavailable(error.message);
      });
    };
    const check = window.setInterval(() => {
      if (Date.now() - lastFrame > 3500) setOnline(false);
    }, 1000);
    return () => {
      disposed = true;
      scope.current.id = "";
      clearInterval(check);
      stream.close();
      live.current?.close();
      live.current = null;
    };
  }, [user, expire, scopeStream, scopeSocket]);
  return { feed, events, config, history, online, unavailable, declare };
}
