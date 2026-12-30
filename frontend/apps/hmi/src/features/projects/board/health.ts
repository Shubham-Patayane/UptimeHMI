import type { ManagedProject, UptimeSpan } from "@uptimehmi/model/managed.ts";
import type { Tone } from "../../../components/tones.ts";

export const DAY = 24 * 60 * 60_000;

/** How a project is now. Beside the states of its bar it can be starting. */
export type Health = UptimeSpan["state"] | "starting";

export const tones: Record<Health, Tone> = {
  ok: "ok",
  alarm: "warn",
  lost: "bad",
  error: "bad",
  stopped: "off",
  starting: "off",
};

/** The states in words, on the bar and in its legend. */
export const stateWords: Record<UptimeSpan["state"], string> = {
  ok: "Running",
  alarm: "Alarm active",
  lost: "PLC not answering",
  error: "Failed",
  stopped: "Stopped",
};

export const silent = (project: ManagedProject) =>
  (project.plcs ?? []).filter((plc) => plc.state === "retrying");

export function healthOf(project: ManagedProject): Health {
  if (project.state === "stopping") return "stopped";
  if (project.state !== "running") return project.state;
  if (silent(project).length) return "lost";
  return project.alarms?.count ? "alarm" : "ok";
}

/** Someone has to look at it. */
export const needsHelp = (project: ManagedProject) => tones[healthOf(project)] === "bad";

const rank: Record<Health, number> = {
  lost: 0,
  error: 0,
  alarm: 1,
  ok: 2,
  starting: 2,
  stopped: 3,
};

/** Problems first, then alarms, the projects that run and the stopped ones. */
export const byAttention = (a: ManagedProject, b: ManagedProject) =>
  rank[healthOf(a)] - rank[healthOf(b)] || a.id.localeCompare(b.id, undefined, { numeric: true });

/** Since when a project is in its state. Undefined until the server noticed the change. */
export function healthSince(project: ManagedProject): number | undefined {
  const last = project.uptime?.at(-1);
  return last?.state === healthOf(project) ? last.from : undefined;
}

/** The time of the server, which looks at its projects every two seconds. The clock of this device may differ. */
export const serverNow = (projects: ManagedProject[]) =>
  Math.max(0, ...projects.map((project) => project.uptime?.at(-1)?.to ?? 0)) || Date.now();

/** The share of the last day in which the project ran and its PLCs answered, in percent. Time in which it was
 * stopped on purpose or nobody watched does not count. Undefined without any other time. */
export function uptimeShare(spans: UptimeSpan[], now: number): number | undefined {
  let up = 0;
  let all = 0;
  for (const { from, to, state } of spans) {
    if (state === "stopped") continue;
    const length = Math.max(0, to - Math.max(from, now - DAY));
    all += length;
    if (state === "ok" || state === "alarm") up += length;
  }
  return all ? (up / all) * 100 : undefined;
}

/** One decimal, rounded down so that only a project without a break shows 100 %. */
export const percent = (share: number | undefined) =>
  share === undefined ? "–" : `${share === 100 ? 100 : (Math.floor(share * 10) / 10).toFixed(1)} %`;
