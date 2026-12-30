import type { ReportDef } from "@uptimehmi/model/reports.ts";
import { stamp } from "@uptimehmi/model/time.ts";
import { Check, Pencil, Trash2 } from "lucide-react";
import { Row } from "../../components/RowTable.tsx";
import { describe, sectionLabels } from "./reportLabels.ts";

type Props = {
  report: ReportDef;
  /** When it runs next, if it is scheduled. */
  next?: number;
  selected: boolean;
  /** Left out for people who may not change reports. */
  onEdit?: () => void;
  onDelete?: () => void;
  /** Another report is being edited. */
  editing: boolean;
  onPick: () => void;
};

/** One report definition: what is in it, when it runs and its buttons. */
export function ReportRow(props: Props) {
  const { report, next, selected, editing, onPick, onEdit, onDelete } = props;
  return (
    <Row>
      <b className="report-name">{report.name}</b>
      <span className="report-content">
        {report.sections.map((section) => sectionLabels[section]).join(", ")}
        <small>
          {report.tags.length} {report.tags.length === 1 ? "tag" : "tags"}
        </small>
      </span>
      <span className="report-when">
        {describe(report)}
        {next !== undefined && <small>Next {stamp(next)}</small>}
      </span>
      <div className="row report-buttons">
        <button className="btn report-pick" onClick={onPick} aria-pressed={selected}>
          {selected && <Check />}
          {selected ? "Selected" : "Select"}
        </button>
        {onEdit && (
          <button
            className="btn"
            onClick={onEdit}
            disabled={editing}
            aria-label={`Edit ${report.name}`}
          >
            <Pencil />
          </button>
        )}
        {onDelete && (
          <button
            className="btn danger"
            aria-label={`Delete ${report.name}`}
            onClick={() => {
              if (
                window.confirm(
                  `Delete the report “${report.name}”? Stored files stay until removed from the server.`,
                )
              )
                onDelete();
            }}
          >
            <Trash2 />
          </button>
        )}
      </div>
    </Row>
  );
}
