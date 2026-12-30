import type { Entry } from "@uptimehmi/model/records.ts";
import { stamp } from "@uptimehmi/model/time.ts";
import { Row, RowTable } from "../../components/RowTable.tsx";
import "./activity.css";

/** What happened, one action per row, newest first. */
export function ActivityRows({ entries }: { entries: Entry[] }) {
  return (
    <RowTable className="activity-rows" columns={["Time", "User", "Action", "Details"]}>
      {entries.map((entry, i) => (
        <Row key={i}>
          <span className="activity-time">{stamp(entry.at)}</span>
          <span className="activity-user">{entry.actor}</span>
          <span className="activity-action">{entry.action}</span>
          <span className="activity-detail">{entry.detail}</span>
        </Row>
      ))}
    </RowTable>
  );
}
