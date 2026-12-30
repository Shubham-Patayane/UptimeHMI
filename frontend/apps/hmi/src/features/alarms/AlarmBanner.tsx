import type { Alarm } from "@uptimehmi/model/records.ts";
import { Bell } from "lucide-react";
import { origin } from "./alarmText.ts";

/** The most urgent active alarm, shown on every page. */
export function AlarmBanner({ active }: { active: Alarm[] }) {
  const first =
    active.find((a) => a.severity === "critical" && a.ackAt === null) ??
    active.find((a) => a.ackAt === null) ??
    active[0];
  if (!first) return null;
  return (
    <div className="banner danger row alarm-banner" role="alert">
      <Bell size={17} />
      {origin(first.tag)} · {first.severity && `${first.severity} · `}
      {first.label} · {first.ackBy ? `Acknowledged by ${first.ackBy}` : "Unacknowledged"}
      <button
        className="link"
        onClick={() => {
          location.hash = "alarms";
        }}
      >
        View active alarms ({active.length})
      </button>
    </div>
  );
}
