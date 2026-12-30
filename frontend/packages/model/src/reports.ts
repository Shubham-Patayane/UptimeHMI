import type { Tag } from "./tags.ts";

export const reportLimit = 16;
export const reportTagLimit = 32;
export const retentionLimit = 100;
export const hourMs = 3600_000;
/** The station keeps seven days of samples, alarms and activity, so no report can reach further back. */
export const maxRangeMs = 7 * 24 * hourMs;

export const reportPeriods = ["shift-8h", "day", "week", "custom"] as const;
export type ReportPeriod = (typeof reportPeriods)[number];
export const reportSections = ["summary", "alarms", "trend", "activity"] as const;
export type ReportSection = (typeof reportSections)[number];
export const reportSchedules = ["none", "daily", "shift"] as const;
export type ReportSchedule = (typeof reportSchedules)[number];

/** `at` is the station's local wall-clock time (HH:MM); a shift schedule runs at it and every 8 h after. */
export type ReportDef = {
  id: string;
  name: string;
  tags: string[];
  period: ReportPeriod;
  sections: ReportSection[];
  schedule: ReportSchedule;
  at: string;
  retention: number;
};

export const periodMs: Record<Exclude<ReportPeriod, "custom">, number> = {
  "shift-8h": 8 * hourMs,
  day: 24 * hourMs,
  week: 7 * 24 * hourMs,
};

const fields = ["id", "name", "tags", "period", "sections", "schedule", "at", "retention"];

export function parseReports(input: unknown, signals: Tag[]): ReportDef[] {
  if (!Array.isArray(input) || input.length > reportLimit)
    throw new Error(`Use up to ${reportLimit} reports`);
  const ids = new Set<string>();
  return input.map((report): ReportDef => {
    if (
      !report ||
      typeof report !== "object" ||
      typeof report.id !== "string" ||
      !/^[\w-]{1,48}$/.test(report.id) ||
      ids.has(report.id)
    )
      throw new Error("Reports need unique, valid IDs");
    ids.add(report.id);
    if (Object.keys(report).some((key) => !fields.includes(key)))
      throw new Error("Unexpected report field");
    const { id, name, tags, period, sections, schedule, at, retention } = report;
    if (typeof name !== "string" || !name.trim() || name.length > 48 || /\p{Cc}/u.test(name)) {
      throw new Error("Report names must contain 1–48 printable characters");
    }
    if (
      !Array.isArray(tags) ||
      tags.length > reportTagLimit ||
      new Set(tags).size !== tags.length
    ) {
      throw new Error(`Report “${name.trim()}” needs up to ${reportTagLimit} distinct tags`);
    }
    for (const tag of tags) {
      if (signals.find((s) => s.id === tag)?.type !== "number") {
        throw new Error(
          `Report “${name.trim()}” can only summarise numeric signals. Rebind or remove ${String(tag)}.`,
        );
      }
    }
    if (!reportPeriods.includes(period)) throw new Error("Choose a report period");
    if (
      !Array.isArray(sections) ||
      !sections.length ||
      new Set(sections).size !== sections.length ||
      sections.some((s) => !reportSections.includes(s))
    )
      throw new Error("Choose at least one report section");
    if (!reportSchedules.includes(schedule)) throw new Error("Choose a report schedule");
    if (typeof at !== "string" || !/^([01]\d|2[0-3]):[0-5]\d$/.test(at))
      throw new Error("Enter the schedule time as HH:MM");
    if (!Number.isInteger(retention) || retention < 1 || retention > retentionLimit) {
      throw new Error(`Keep 1–${retentionLimit} scheduled reports`);
    }
    if (period === "custom" && schedule !== "none")
      throw new Error("Custom-period reports run on demand only");
    return {
      id,
      name: name.trim(),
      tags: [...tags],
      period,
      sections: reportSections.filter((s) => sections.includes(s)),
      schedule,
      at,
      retention,
    };
  });
}

/** The range a run covers: the period ending now, or the explicit custom range. */
export function periodRange(
  period: ReportPeriod,
  now: number,
  custom?: { from: number; to: number },
) {
  if (period !== "custom") return { from: now - periodMs[period], to: now };
  if (!custom) throw new Error("Choose a start and end time");
  return custom;
}

export function rangeProblem({ from, to }: { from: number; to: number }, now: number) {
  if (!Number.isSafeInteger(from) || !Number.isSafeInteger(to) || from >= to)
    return "The start must be before the end";
  if (to - from > maxRangeMs) return "A report covers at most 7 days";
  if (from < now - maxRangeMs) return "The station keeps 7 days of history; choose a later start";
  return "";
}

export const blankReport = (id: string, tags: string[]): ReportDef => ({
  id,
  name: "Shift report",
  tags,
  period: "shift-8h",
  sections: ["summary", "alarms", "trend", "activity"],
  schedule: "none",
  at: "06:00",
  retention: 7,
});
