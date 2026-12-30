import type { ManagedProject } from "@uptimehmi/model/managed.ts";
import { duration } from "@uptimehmi/model/time.ts";
import { byAttention, healthOf, healthSince, needsHelp, silent } from "./health.ts";

const words = "no one two three four five six seven eight nine ten".split(" ");
const number = (n: number) => words[n] ?? String(n);
const capital = (text: string) => text[0].toUpperCase() + text.slice(1);
const list = (names: string[]) =>
  names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;

function trouble(project: ManagedProject, now: number) {
  if (healthOf(project) === "error") return "It stopped after a failure.";
  const plcs = silent(project).length;
  const since = healthSince(project);
  if (since !== undefined && now - since < 60_000)
    return plcs === 1 ? "Its PLC just stopped answering." : "Its PLCs just stopped answering.";
  const time = since === undefined ? "" : ` for ${duration(now - since)}`;
  return plcs === 1
    ? `Its PLC has not answered${time}.`
    : `${capital(number(plcs))} of its PLCs have not answered${time}.`;
}

function alarms(projects: ManagedProject[]) {
  if (projects.length > 2) return `${capital(number(projects.length))} projects have alarms.`;
  return projects
    .map(({ name, alarms }) => {
      const count = alarms?.count ?? 0;
      return `${name} has ${count === 1 ? "an alarm" : `${count} alarms`}.`;
    })
    .join(" ");
}

function rest(normal: number, starting: number, stopped: number, all: number) {
  if (normal === all && all > 1) return `All ${number(all)} projects run normally.`;
  const parts = [
    normal && `${number(normal)} ${normal === 1 ? "project runs" : "projects run"} normally`,
    starting && `${number(starting)} ${starting === 1 ? "is" : "are"} starting`,
    stopped && `${number(stopped)} ${stopped === 1 ? "is" : "are"} stopped`,
  ].filter((part) => typeof part === "string");
  return parts.length ? `${capital(list(parts))}.` : "";
}

/** The state of all projects in a few sentences. `lead` is set while a project needs someone. */
export function summary(projects: ManagedProject[], now: number): { lead: string; text: string } {
  const sorted = [...projects].sort(byAttention);
  const bad = sorted.filter(needsHelp);
  const count = (health: string) => sorted.filter((p) => healthOf(p) === health).length;
  const sentences = [
    bad.length === 1 && trouble(bad[0], now),
    alarms(sorted.filter((p) => healthOf(p) === "alarm")),
    rest(count("ok"), count("starting"), count("stopped"), sorted.length),
  ];
  const [first, second] = bad;
  const lead =
    bad.length > 2
      ? `${first.name} and ${number(bad.length - 1)} other projects need you.`
      : second
        ? `${first.name} and ${second.name} need you.`
        : first
          ? `${first.name} needs you.`
          : "";
  return { lead, text: sentences.filter(Boolean).join(" ") };
}
