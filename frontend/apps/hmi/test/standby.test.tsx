import { act, render, renderHook, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import type { User } from "@uptimehmi/model/protocol.ts";
import { launchPart, takeLaunchParts } from "../src/clientApp.ts";
import * as address from "../src/features/standby/address.ts";
import { MainPcOffer } from "../src/features/standby/MainPcOffer.tsx";
import { StandbyBanner } from "../src/features/standby/StandbyBanner.tsx";
import { useStandby } from "../src/features/standby/useStandby.ts";

const app = { port: 50123, token: "abcdefghijklmnopqrstuvwxyz012345" };
const operator: User = { name: "ana", role: "operator", local: false };
const pages = { address: "http://127.0.0.1:6000", key: "the-key" };

vi.mock("../src/features/standby/address.ts", async (original) => ({
  ...(await original<typeof address>()),
  moveTo: vi.fn(),
}));

/** The client app of a PC that runs the project, and the server; either can be off. */
const network = { server: true, serverState: "online", screens: pages.address as string | null };

beforeEach(() => {
  Object.assign(network, { server: true, serverState: "online", screens: pages.address });
  localStorage.setItem("uptimehmi-logger", JSON.stringify(app));
  vi.stubGlobal("fetch", async (url: string) => {
    if (url.includes("/sequences/status"))
      return Response.json({
        client: "pc-1",
        screens: network.screens,
        server: { state: network.serverState },
      });
    if (url.includes("/sequences/visit")) return Response.json(pages);
    if (!network.server) throw new TypeError("Failed to fetch");
    if (url === "/api/this-pc")
      return Response.json({ server: "https://10.0.0.5:4188", online: true });
    if (url.endsWith("/visit")) return Response.json({ ticket: "t" });
    if (url.startsWith("/api/sequence-hosts/"))
      return Response.json({ host: "server", pending: null });
    return Response.json("Not found", { status: 404 });
  });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.mocked(address.moveTo).mockClear();
  localStorage.clear();
  sessionStorage.clear();
});

test("the window keeps its page and the way to the client app when it moves", () => {
  const url = address.pageAt(pages.address, "line", "runtime", app, "the-key");
  expect(url).toBe(
    `http://127.0.0.1:6000/projects/line/#runtime&go-on=the-key&logger=50123.${app.token}`,
  );
  expect(takeLaunchParts(new URL(url).hash)).toEqual({
    hash: "runtime",
    address: app,
    goOn: "the-key",
  });
  expect(takeLaunchParts(`#${launchPart(app)}`).hash).toBe("");
  expect(address.pageAt("https://s", "line", "", null)).toBe("https://s/projects/line/#");
});

test("a key belongs to one person and one project", () => {
  address.keepPages({ ...pages, project: "line", user: "ana", at: 1 });
  expect(address.keptPages("line", "ana")?.key).toBe("the-key");
  expect(address.keptPages("line", "bob")).toBeNull();
  expect(address.keptPages("other", "ana")).toBeNull();
  address.forgetPages();
  expect(address.keptPages("line", "ana")).toBeNull();
});

describe("when the server goes off", () => {
  const start = async (careful = false) => {
    vi.useFakeTimers();
    const view = renderHook((props) => useStandby({ project: "line", user: operator, ...props }), {
      initialProps: { online: true, careful },
    });
    await act(() => vi.advanceTimersByTimeAsync(100));
    expect(address.keptPages("line", "ana")?.address).toBe(pages.address);
    Object.assign(network, { server: false, serverState: "offline" });
    view.rerender({ online: false, careful });
    return view;
  };

  test("the window moves to this PC's own pages after a short wait", async () => {
    await start();
    await act(() => vi.advanceTimersByTimeAsync(4000));
    expect(address.moveTo).not.toHaveBeenCalled();
    await act(() => vi.advanceTimersByTimeAsync(2000));
    expect(address.moveTo).toHaveBeenCalledExactlyOnceWith(pages.address, "line", "the-key");
  });

  test("it only offers to move while something may not be saved", async () => {
    const { result } = await start(true);
    await act(() => vi.advanceTimersByTimeAsync(6000));
    expect(address.moveTo).not.toHaveBeenCalled();
    result.current.goOn?.();
    expect(address.moveTo).toHaveBeenCalledOnce();
  });

  test("it stays while the PC still reaches the server", async () => {
    const { result } = await start();
    network.serverState = "online";
    await act(() => vi.advanceTimersByTimeAsync(20_000));
    expect(address.moveTo).not.toHaveBeenCalled();
    expect(result.current.goOn).toBeUndefined();
  });
});

test("this PC's own pages offer the way back once the server answers", async () => {
  const user: User = { ...operator, thisPc: true };
  const { result } = renderHook(() =>
    useStandby({ project: "line", user, online: true, careful: false }),
  );
  expect(result.current.here).toBe(true);
  await waitFor(() => expect(result.current.goBack).toBeDefined());
  result.current.goBack?.();
  expect(address.moveTo).toHaveBeenCalledWith("https://10.0.0.5:4188", "line");
});

test("the banner says which machine is shown", async () => {
  const go = vi.fn();
  const { rerender, container } = render(<StandbyBanner standby={{ here: false }} />);
  expect(container.innerHTML).toBe("");
  rerender(<StandbyBanner standby={{ here: true }} />);
  expect(screen.getByRole("status").textContent).toContain("This PC carries on");
  rerender(<StandbyBanner standby={{ here: true, goBack: go }} />);
  await userEvent.click(screen.getByRole("button", { name: "Go back to the server" }));
  rerender(<StandbyBanner standby={{ here: false, goOn: go }} />);
  await userEvent.click(screen.getByRole("button", { name: "Continue on this PC" }));
  expect(go).toHaveBeenCalledTimes(2);
});

test("an engineer at a client PC is told once that it can be the main PC", async () => {
  const first = render(<MainPcOffer project="line" />);
  await userEvent.click(await screen.findByRole("button", { name: "Not on this PC" }));
  expect(first.container.innerHTML).toBe("");
  first.unmount();
  const again = render(<MainPcOffer project="line" />);
  await act(() => new Promise((done) => setTimeout(done, 20)));
  expect(again.container.innerHTML).toBe("");
});
