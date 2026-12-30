import type { ReportDef, ReportPeriod, ReportSection } from "@uptimehmi/model/reports.ts";

export const periods: [ReportPeriod, string][] = [
  ["shift-8h", "Last 8 h shift"],
  ["day", "Last 24 h"],
  ["week", "Last 7 days"],
  ["custom", "Custom range"],
];
export const sectionLabels: Record<ReportSection, string> = {
  summary: "Tag statistics",
  alarms: "Alarms",
  trend: "Trend sparklines",
  activity: "Activity",
};
export const schedules = {
  none: "On demand only",
  daily: "Daily at",
  shift: "Every 8 h shift from",
} as const;

export const describe = (report: ReportDef) =>
  report.schedule === "none" ? schedules.none : `${schedules[report.schedule]} ${report.at}`;
