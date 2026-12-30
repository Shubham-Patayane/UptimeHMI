import { toggled } from "@uptimehmi/model/lists.ts";
import { CardHead } from "../../components/CardHead.tsx";
import { FormButtons } from "../../components/FormButtons.tsx";
import { Pencil, Plus, Save } from "lucide-react";
import {
  parseReports,
  type ReportDef,
  type ReportPeriod,
  reportSections,
  reportTagLimit,
  retentionLimit,
} from "@uptimehmi/model/reports.ts";
import type { Tag } from "@uptimehmi/model/tags.ts";
import { periods, schedules, sectionLabels } from "./reportLabels.ts";

type EditorProps = {
  draft: ReportDef;
  /** The report is not saved yet. */
  isNew: boolean;
  signals: Tag[];
  onChange: (draft: ReportDef) => void;
  onCancel: () => void;
  onSave: () => void;
};

export function ReportEditor({ draft, isNew, signals, onChange, onCancel, onSave }: EditorProps) {
  const edit = (patch: Partial<ReportDef>) => onChange({ ...draft, ...patch });
  let problem = "";
  try {
    parseReports([draft], signals);
  } catch (error) {
    problem = (error as Error).message;
  }
  return (
    <section className="card">
      <CardHead icon={isNew ? Plus : Pencil} title={isNew ? "New report" : "Edit report"} />
      <form
        className="reports-form"
        onSubmit={(e) => {
          e.preventDefault();
          onSave();
        }}
      >
        <label className="row">
          Name
          <input
            value={draft.name}
            maxLength={48}
            onChange={(e) => edit({ name: e.target.value })}
          />
        </label>
        <div className="row">
          <b>Tags</b>
          <small>
            {draft.tags.length} of up to {reportTagLimit} numeric signals
          </small>
        </div>
        <div className="reports-tags">
          {signals.map((signal) => (
            <label key={signal.id} className="row">
              <input
                type="checkbox"
                checked={draft.tags.includes(signal.id)}
                onChange={() => edit({ tags: toggled(draft.tags, signal.id) })}
              />
              <span>
                {signal.label}
                <small className="mono">
                  {signal.id}
                  {signal.unit && ` · ${signal.unit}`}
                </small>
              </span>
            </label>
          ))}
        </div>
        <div className="row">
          <b>Sections</b>
          {reportSections.map((section) => (
            <label key={section} className="row">
              <input
                type="checkbox"
                checked={draft.sections.includes(section)}
                onChange={() => edit({ sections: toggled(draft.sections, section) })}
              />
              {sectionLabels[section]}
            </label>
          ))}
        </div>
        <label className="row">
          Default period
          <select
            value={draft.period}
            onChange={(e) => {
              const period = e.target.value as ReportPeriod;
              edit(period === "custom" ? { period, schedule: "none" } : { period });
            }}
          >
            {periods.map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <div className="row">
          Schedule
          <select
            aria-label="Schedule"
            value={draft.schedule}
            disabled={draft.period === "custom"}
            onChange={(e) => edit({ schedule: e.target.value as ReportDef["schedule"] })}
          >
            {(Object.keys(schedules) as ReportDef["schedule"][]).map((key) => (
              <option key={key} value={key}>
                {schedules[key]}
              </option>
            ))}
          </select>
          {draft.schedule !== "none" && (
            <>
              <input
                type="time"
                aria-label="Schedule time"
                value={draft.at}
                onChange={(e) => edit({ at: e.target.value })}
              />
              <label className="row">
                Keep latest
                <input
                  type="number"
                  className="reports-retention"
                  min={1}
                  max={retentionLimit}
                  value={draft.retention}
                  onChange={(e) => edit({ retention: Number(e.target.value) })}
                />
              </label>
            </>
          )}
        </div>
        <small>
          Scheduled times use the station's clock. Each run covers the default period ending at the
          scheduled time.
        </small>
        {problem && <span className="danger">{problem}</span>}
        <FormButtons submit="Save report" icon={Save} disabled={!!problem} onCancel={onCancel} />
      </form>
    </section>
  );
}
