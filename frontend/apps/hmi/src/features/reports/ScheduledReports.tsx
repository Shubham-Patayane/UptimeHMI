import { stamp } from "@uptimehmi/model/time.ts";
import { CardHead } from "../../components/CardHead.tsx";
import { CalendarClock, Download, FileText } from "lucide-react";
import { Empty } from "../../components/Empty.tsx";
import { Row, RowTable } from "../../components/RowTable.tsx";
import type { Generated } from "./reportFiles.ts";
import "./reportRows.css";

type Props = {
  generated: Generated[];
  onRefresh: () => void;
  onOpen: (item: Generated, format: "html" | "csv") => void;
};

/** Reports the station has already made and stored. */
export function ScheduledReports({ generated, onRefresh, onOpen }: Props) {
  return (
    <section className="card">
      <CardHead icon={CalendarClock} title="Scheduled reports" count={generated.length}>
        <button className="btn" onClick={onRefresh}>
          Refresh
        </button>
      </CardHead>
      {generated.length ? (
        <RowTable className="report-files" columns={["Report", "From", "To", ""]}>
          {generated.map((item) => (
            <Row key={item.file}>
              <b className="report-name">{item.name}</b>
              <span className="report-from">{stamp(item.from)}</span>
              <span className="report-to">{stamp(item.to)}</span>
              <div className="row report-buttons">
                {item.formats.includes("html") && (
                  <button className="btn" onClick={() => onOpen(item, "html")}>
                    <FileText />
                    View
                  </button>
                )}
                {item.formats.includes("csv") && (
                  <button className="btn" onClick={() => onOpen(item, "csv")}>
                    <Download />
                    CSV
                  </button>
                )}
              </div>
            </Row>
          ))}
        </RowTable>
      ) : (
        <Empty>Scheduled reports appear here after their first run.</Empty>
      )}
    </section>
  );
}
