import { useState } from "react";
import { CardHead } from "../../components/CardHead.tsx";
import { Download, FileClock, ShieldCheck } from "lucide-react";
import type { Entry } from "@uptimehmi/model/records.ts";
import { api } from "@uptimehmi/station-client/connection.ts";
import { Empty } from "../../components/Empty.tsx";
import { SearchBox } from "../../components/SearchBox.tsx";
import { ActivityRows } from "./ActivityRows.tsx";
import {
  auditSummary,
  distinct,
  entriesCsv,
  filterEntries,
  type AuditReport,
  type EntryFilter,
} from "./activity.ts";

function download(entries: Entry[]) {
  const url = URL.createObjectURL(
    new Blob([entriesCsv(entries)], { type: "text/csv;charset=utf-8" }),
  );
  const link = document.createElement("a");
  link.href = url;
  link.download = `activity-${new Date().toISOString().slice(0, 10)}.csv`;
  link.click();
  URL.revokeObjectURL(url);
}

export function ActivityLog({ entries, admin = false }: { entries: Entry[]; admin?: boolean }) {
  const [filter, setFilter] = useState<EntryFilter>({ actor: "", action: "", text: "" });
  const [audit, setAudit] = useState("");
  const [checking, setChecking] = useState(false);
  const shown = filterEntries(entries, filter);
  async function check() {
    setChecking(true);
    try {
      setAudit(auditSummary(await api<AuditReport>("audit/verify")));
    } catch (error) {
      setAudit((error as Error).message);
    } finally {
      setChecking(false);
    }
  }
  function pick(key: "actor" | "action", label: string) {
    const options = distinct(entries, key);
    // Keep the chosen value listed after its last entry rolls out of the log.
    if (filter[key] && !options.includes(filter[key])) options.unshift(filter[key]);
    return (
      <select
        aria-label={`Filter by ${label}`}
        value={filter[key]}
        onChange={(e) => setFilter({ ...filter, [key]: e.target.value })}
      >
        <option value="">All {label}s</option>
        {options.map((value) => (
          <option key={value} value={value}>
            {value}
          </option>
        ))}
      </select>
    );
  }
  return (
    <section className="card">
      <CardHead
        icon={FileClock}
        title="Recent activity"
        count={
          shown.length === entries.length ? entries.length : `${shown.length} of ${entries.length}`
        }
      >
        <div className="row">
          <SearchBox
            label="Find in activity"
            value={filter.text ?? ""}
            onChange={(text) => setFilter({ ...filter, text })}
          />
          {pick("actor", "user")}
          {pick("action", "action")}
          <button className="btn" disabled={!shown.length} onClick={() => download(shown)}>
            <Download />
            Export CSV
          </button>
          {admin && (
            <button className="btn" disabled={checking} onClick={() => void check()}>
              <ShieldCheck />
              {checking ? "Checking…" : "Check integrity"}
            </button>
          )}
        </div>
      </CardHead>
      {admin && audit && (
        <p className={`banner${audit.startsWith("Broken") ? " danger" : ""}`} role="status">
          {audit}
        </p>
      )}
      {shown.length ? (
        <ActivityRows entries={shown} />
      ) : (
        <Empty>
          {entries.length ? "No activity matches these filters." : "No activity recorded."}
        </Empty>
      )}
    </section>
  );
}
