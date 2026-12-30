import { maxRangeMs, type ReportPeriod } from "@uptimehmi/model/reports.ts";
import { CardHead } from "../../components/CardHead.tsx";
import { Download, Play } from "lucide-react";
import { localInput } from "./reportFiles.ts";
import { periods } from "./reportLabels.ts";

type Props = {
  name: string;
  period: ReportPeriod;
  setPeriod: (period: ReportPeriod) => void;
  /** The range typed for a custom period. */
  custom: { from: string; to: string };
  setCustom: (range: { from: string; to: string }) => void;
  busy: boolean;
  message: string;
  onRun: (format: "html" | "csv") => void;
};

/** Chooses the period and runs the selected report. */
export function RunReport({
  name,
  period,
  setPeriod,
  custom,
  setCustom,
  busy,
  message,
  onRun,
}: Props) {
  return (
    <section className="card">
      <CardHead icon={Play} title={<>Run {name}</>} />
      <div className="reports-run">
        <label className="row">
          Period
          <select value={period} onChange={(e) => setPeriod(e.target.value as ReportPeriod)}>
            {periods.map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
        {period === "custom" && (
          <>
            <label className="row">
              From
              <input
                type="datetime-local"
                value={custom.from}
                min={localInput(Date.now() - maxRangeMs)}
                onChange={(e) => setCustom({ ...custom, from: e.target.value })}
              />
            </label>
            <label className="row">
              To
              <input
                type="datetime-local"
                value={custom.to}
                onChange={(e) => setCustom({ ...custom, to: e.target.value })}
              />
            </label>
          </>
        )}
        <button className="btn primary" disabled={busy} onClick={() => onRun("html")}>
          <Play />
          {busy ? "Running…" : "Run now"}
        </button>
        <button className="btn" disabled={busy} onClick={() => onRun("csv")}>
          <Download />
          CSV
        </button>
        {message && (
          <span className="danger" role="status">
            {message}
          </span>
        )}
      </div>
    </section>
  );
}
