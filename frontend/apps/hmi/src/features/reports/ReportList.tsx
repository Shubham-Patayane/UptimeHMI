import { type ReportDef, reportLimit } from "@uptimehmi/model/reports.ts";
import { CardHead } from "../../components/CardHead.tsx";
import { FileText, Plus } from "lucide-react";
import { Empty } from "../../components/Empty.tsx";
import { RowTable } from "../../components/RowTable.tsx";
import type { Listing } from "./reportFiles.ts";
import { ReportRow } from "./ReportRow.tsx";
import "./reportRows.css";

type Props = {
  reports: ReportDef[];
  /** When each scheduled report runs next. */
  next: Listing["next"];
  selected?: string;
  /** Engineers define reports; `canEdit` is false while the station cannot save. */
  author: boolean;
  canEdit: boolean;
  editing: boolean;
  onPick: (id: string) => void;
  onNew: () => void;
  onEdit: (report: ReportDef) => void;
  onDelete: (report: ReportDef) => void;
};

export function ReportList({
  reports,
  next,
  selected,
  author,
  canEdit,
  editing,
  onPick,
  onNew,
  onEdit,
  onDelete,
}: Props) {
  return (
    <section className="card">
      <CardHead icon={FileText} title="Report definitions" count={reports.length}>
        {canEdit && (
          <button
            className="btn primary"
            disabled={reports.length >= reportLimit || editing}
            onClick={onNew}
          >
            <Plus />
            New report
          </button>
        )}
      </CardHead>
      {reports.length ? (
        <RowTable className="report-rows" columns={["Report", "Contents", "Runs", ""]}>
          {reports.map((r) => (
            <ReportRow
              key={r.id}
              report={r}
              next={next[r.id] || undefined}
              selected={r.id === selected}
              editing={editing}
              onPick={() => onPick(r.id)}
              onEdit={canEdit ? () => onEdit(r) : undefined}
              onDelete={canEdit ? () => onDelete(r) : undefined}
            />
          ))}
        </RowTable>
      ) : (
        <Empty>
          {author
            ? "No reports yet. Add one to summarise a shift, day or week."
            : "No reports defined. An engineer can add them."}
        </Empty>
      )}
    </section>
  );
}
