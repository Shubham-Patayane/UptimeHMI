import { stationBase } from "@uptimehmi/station-client/connection.ts";

/** A report the station made on its schedule. */
export type Generated = {
  report: string;
  name: string;
  from: number;
  to: number;
  file: string;
  formats: string[];
};
export type Listing = { generated: Generated[]; next: Record<string, number> };
// Reports can take a while over a week of samples; the shared api() helper gives up after 10 s.
export async function fetchText(path: string) {
  const response = await fetch(`${stationBase}/api/${path}`, {
    signal: AbortSignal.timeout(120_000),
  });
  if (!response.ok) {
    const message: unknown = await response.json().catch(() => null);
    throw new Error(typeof message === "string" ? message : "Request failed");
  }
  return response.text();
}

/** A `datetime-local` value in the browser's zone. */
export const localInput = (at: number) =>
  new Date(at - new Date(at).getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
/** The same time for a file name. */
export const fileStamp = (at: number) => localInput(at).replace(/[-:]/g, "").replace("T", "-");
