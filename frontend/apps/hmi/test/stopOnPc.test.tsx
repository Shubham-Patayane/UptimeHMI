import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { forgetRunGrants, stopOnThisPc } from "../src/features/sequences/hosts.ts";

const address = { port: 5000, token: "t" };
const key = "uptimehmi-run-grant:line";
let calls: string[];

/** Answers the client app with `app(grant)`; the server hands out a grant or never answers. */
function network(app: (grant: string) => Response | Promise<Response>, server = true) {
  calls = [];
  vi.stubGlobal("fetch", (url: string, init: RequestInit) => {
    if (url.startsWith("http://127.0.0.1")) {
      const { grant } = JSON.parse(init.body as string) as { grant: string };
      calls.push(`app ${grant}`);
      return Promise.resolve(app(grant));
    }
    calls.push("server");
    return server ? Promise.resolve(Response.json({ token: "new" })) : new Promise(() => {});
  });
}

beforeEach(() => sessionStorage.clear());
afterEach(() => vi.unstubAllGlobals());

test("stops at once while the server does not answer", async () => {
  sessionStorage.setItem(key, "kept");
  network(() => Response.json({}), false);
  await stopOnThisPc(address, "line", "pc");
  expect(calls).toEqual(["app kept"]);
});

test("asks the server for a new grant when the client app does not accept the kept one", async () => {
  sessionStorage.setItem(key, "old");
  network((grant) =>
    grant === "new" ? Response.json({}) : Response.json("Sign in again", { status: 403 }),
  );
  await stopOnThisPc(address, "line", "pc");
  expect(calls).toEqual(["app old", "server", "app new"]);
});

test("does not bother the server when the client app is not running", async () => {
  sessionStorage.setItem(key, "kept");
  network(() => Promise.reject(new TypeError("refused")));
  await expect(stopOnThisPc(address, "line", "pc")).rejects.toThrow("not connected on this PC");
  expect(calls).toEqual(["app kept"]);
});

test("signing out leaves no grant for the next person", () => {
  sessionStorage.setItem(key, "kept");
  sessionStorage.setItem("other", "stays");
  forgetRunGrants();
  expect(Object.keys(sessionStorage)).toEqual(["other"]);
});
