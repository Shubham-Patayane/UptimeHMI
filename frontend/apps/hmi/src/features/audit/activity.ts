import type { Entry } from "@uptimehmi/model/records.ts";
import { matches } from "../../components/matches.ts";

export type EntryFilter = { actor: string; action: string; text?: string };

export const distinct = (entries: Entry[], key: "actor" | "action") =>
  [...new Set(entries.map((e) => e[key]))].sort((a, b) => a.localeCompare(b));

/** An empty field matches every entry. */
export const filterEntries = (entries: Entry[], { actor, action, text = "" }: EntryFilter) =>
  entries.filter(
    (e) =>
      (!actor || e.actor === actor) &&
      (!action || e.action === action) &&
      matches(text, e.actor, e.action, e.detail),
  );

// Spreadsheets run cells that start with these characters as formulas.
function cell(text: string) {
  const safe = /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
  return /[",\r\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
}

export type AuditReport = {
  intact: boolean;
  entries: number;
  firstBroken: number | null;
  head: string | null;
};

export function auditSummary(report: AuditReport): string {
  if (report.intact)
    return `Intact · ${report.entries} ${report.entries === 1 ? "entry" : "entries"}`;
  return report.firstBroken === null ? "Broken" : `Broken at entry ${report.firstBroken}`;
}

export function entriesCsv(entries: Entry[]) {
  const rows = entries.map((e) => [new Date(e.at).toISOString(), e.actor, e.action, e.detail]);
  return (
    [["Time (UTC)", "User", "Action", "Detail"], ...rows]
      .map((row) => row.map(cell).join(","))
      .join("\r\n") + "\r\n"
  );
}
