import type { ReactNode } from "react";
import type { Alarm } from "@uptimehmi/model/records.ts";
import { stamp } from "@uptimehmi/model/time.ts";
import { Row, RowTable } from "../../components/RowTable.tsx";
import { origin, reasons } from "./alarmText.ts";

type Props = {
  alarm: Alarm;
  /** The signal has no usable reading, so the alarm holds its last state. */
  unavailable: boolean;
  online: boolean;
  acknowledge?: (id: number) => Promise<void>;
};

/** Alarms under one row of headings. Both lists on the page share the column widths, so they line up. */
export function OccurrenceList({ children }: { children: ReactNode }) {
  return (
    <RowTable
      className="occurrence-lines"
      columns={["Alarm", "Severity", "Signal", "Raised", "State", "Acknowledged"]}
    >
      {children}
    </RowTable>
  );
}

/** One time an alarm was raised, with how it ended and who acknowledged it. */
export function AlarmOccurrence({ alarm: a, unavailable, online, acknowledge }: Props) {
  const active = a.clearedAt === null;
  return (
    <Row>
      <div>
        <b>{a.label}</b> <small className="mono">#{a.id}</small>
      </div>
      <span className="alarm-severity">{a.severity}</span>
      <div className="occurrence-signal">
        {origin(a.tag)}
        {a.tag && <small className="mono">{a.tag}</small>}
      </div>
      <span className="occurrence-raised">{stamp(a.raisedAt)}</span>
      <div className={`occurrence-state ${active ? "danger" : ""}`}>
        {active ? "Active" : a.clearReason ? reasons[a.clearReason] : "Cleared"}
        {a.clearedAt !== null ? (
          <small>Ended {stamp(a.clearedAt)}</small>
        ) : (
          unavailable && <small className="danger">Signal unavailable · holding active</small>
        )}
      </div>
      <div className="occurrence-ack">
        {a.ackAt !== null ? (
          <>
            Acknowledged by {a.ackBy}
            <small>{stamp(a.ackAt)}</small>
          </>
        ) : acknowledge ? (
          <button
            className="btn"
            disabled={!online}
            aria-label={`Acknowledge ${a.label} #${a.id}`}
            onClick={() => void acknowledge(a.id).catch(() => {})}
          >
            Acknowledge
          </button>
        ) : (
          "Unacknowledged"
        )}
      </div>
    </Row>
  );
}
