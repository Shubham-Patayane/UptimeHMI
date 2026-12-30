import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, test, vi } from "vitest";
import type { User } from "@uptimehmi/model/protocol.ts";
import { api, SignedOut, useStation } from "@uptimehmi/station-client/connection.ts";
import { mockApi, Refused } from "../../../testing/api.ts";

describe("api", () => {
  test("sends data as JSON and returns the answer", async () => {
    const calls = mockApi({ command: { ok: true } });
    expect(await api("command", { kind: "stop" })).toEqual({ ok: true });
    expect(calls).toEqual([{ path: "command", method: "POST", body: { kind: "stop" } }]);
  });

  test("passes on why the station refused", async () => {
    mockApi({
      command: () => {
        throw new Refused(409, "Value changed on another panel");
      },
    });
    await expect(api("command", {})).rejects.toThrow("Value changed on another panel");
  });

  test("tells a signed-out account apart from other errors", async () => {
    mockApi({
      me: () => {
        throw new Refused(401, "no");
      },
    });
    await expect(api("me")).rejects.toBeInstanceOf(SignedOut);
  });
});

/** Stands in for the browser's event stream; `send` is the station speaking. */
class Stream {
  static CLOSED = 2;
  static last: Stream;
  readyState = 1;
  onopen?: () => void;
  onerror?: () => void;
  closed = false;
  private listeners: Record<string, (event: { data: string }) => void> = {};
  constructor(readonly url: string) {
    Stream.last = this;
  }
  addEventListener(name: string, listen: (event: { data: string }) => void) {
    this.listeners[name] = listen;
  }
  send(name: string, data: unknown = {}) {
    act(() => this.listeners[name]({ data: JSON.stringify(data) }));
  }
  close() {
    this.closed = true;
  }
}

class Socket {
  static OPEN = 1;
  static last: Socket;
  readyState = 1;
  sent: unknown[] = [];
  onmessage?: (event: { data: string }) => void;
  constructor(readonly url: string) {
    Socket.last = this;
  }
  send(text: string) {
    this.sent.push(JSON.parse(text));
  }
  close() {}
}

const user: User = { name: "sam", role: "operator", local: false };
const frame = (values: object, extra: object = {}) => ({ at: 1, clients: 1, values, ...extra });

describe("useStation", () => {
  let calls: ReturnType<typeof mockApi>;
  beforeEach(() => {
    vi.stubGlobal("EventSource", Stream);
    vi.stubGlobal("WebSocket", Socket);
    calls = mockApi({ history: [{ at: 1, values: {} }], "stream/scope": null });
  });
  const start = () => {
    const expire = vi.fn();
    return {
      expire,
      ...renderHook((who: User | null) => useStation(who, expire), {
        initialProps: user as User | null,
      }),
    };
  };

  test("is online from the first values and merges changes into them", () => {
    const { result } = start();
    expect(result.current.online).toBe(false);
    Stream.last.send("feed", frame({ level: 1, pump: true }));
    expect(result.current.online).toBe(true);
    Stream.last.send("feed", frame({ level: 2 }, { delta: true }));
    expect(result.current.feed?.values).toEqual({ level: 2, pump: true });
    Stream.last.send("feed", frame({ level: null }, { delta: true }));
    expect(result.current.feed?.values).toEqual({ pump: true });
  });

  test("goes offline when the values stop, even if the connection stays open", () => {
    vi.useFakeTimers();
    try {
      const { result } = start();
      Stream.last.send("feed", frame({}));
      act(() => void vi.advanceTimersByTime(3000));
      expect(result.current.online).toBe(true);
      act(() => void vi.advanceTimersByTime(2000));
      expect(result.current.online).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });

  test("joins stored history with samples that arrived first, once each", async () => {
    calls = mockApi({ history: [1, 2, 3].map((at) => ({ at, values: {} })) });
    const { result } = start();
    Stream.last.send("sample", { at: 3, values: {} });
    Stream.last.send("sample", { at: 4, values: {} });
    Stream.last.send("sample", { at: 4, values: {} });
    act(() => Stream.last.onopen?.());
    await waitFor(() => expect(result.current.history.map((s) => s.at)).toEqual([1, 2, 3, 4]));
  });

  // The stream and the socket are two panels to the station. Mixing up their ids is refused with HTTP 400.
  test("declares the shown tags on both connections, each under its own id", async () => {
    const { result } = start();
    Stream.last.send("stream", { id: "stream-1" });
    act(() => Socket.last.onmessage?.({ data: '{"event":"stream","data":{"id":"socket-1"}}' }));
    act(() => result.current.declare(["level"]));
    await waitFor(() => expect(calls).toHaveLength(1));
    expect(calls[0]).toMatchObject({
      path: "stream/scope",
      body: { stream: "stream-1", tags: ["level"] },
    });
    expect(Socket.last.sent).toEqual([{ kind: "scope", tags: ["level"] }]);
    act(() => result.current.declare(["level"]));
    expect(calls).toHaveLength(1);
  });

  test("declares them again after the connection was replaced", async () => {
    const { result } = start();
    act(() => result.current.declare(["level"]));
    Stream.last.send("stream", { id: "stream-2" });
    await waitFor(() => expect(calls).toHaveLength(1));
    expect(calls[0].body).toEqual({ stream: "stream-2", tags: ["level"] });
  });

  test("says when the project was stopped", () => {
    const { result } = start();
    Stream.last.send("feed", frame({}));
    Stream.last.send("stopped");
    expect(result.current.online).toBe(false);
    expect(result.current.unavailable).toMatch(/Project stopped/);
  });

  test("an ended session signs out", () => {
    const { expire } = start();
    Stream.last.send("expired");
    expect(expire).toHaveBeenCalledOnce();
  });

  test("signing out closes the stream and forgets the values", () => {
    const { result, rerender } = start();
    Stream.last.send("feed", frame({ level: 1 }));
    rerender(null);
    expect(Stream.last.closed).toBe(true);
    expect(result.current.feed).toBeUndefined();
    expect(result.current.online).toBe(false);
  });
});
