import { vi } from "vitest";

export type Call = { path: string; method: string; body: unknown };
/** An answer for one path: data, or a function of the request body. Throw a `Refused` to answer with an error. */
type Answers = Record<string, unknown>;

export class Refused extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

/** Answers station requests from `answers`, keyed by the path after `/api/`, and lists the calls made. */
export function mockApi(answers: Answers): Call[] {
  const calls: Call[] = [];
  vi.stubGlobal("fetch", async (url: string, init: RequestInit = {}) => {
    const path = url.split("/api/")[1];
    const body: unknown = init.body ? JSON.parse(String(init.body)) : undefined;
    calls.push({ path, method: init.method ?? "GET", body });
    const reply = (status: number, data: unknown) =>
      new Response(JSON.stringify(data), {
        status,
        headers: { "Content-Type": "application/json" },
      });
    if (!Object.hasOwn(answers, path)) return reply(404, "Not found");
    const answer = answers[path];
    try {
      return reply(200, typeof answer === "function" ? await answer(body) : answer);
    } catch (error) {
      if (error instanceof Refused) return reply(error.status, error.message);
      throw error;
    }
  });
  return calls;
}
