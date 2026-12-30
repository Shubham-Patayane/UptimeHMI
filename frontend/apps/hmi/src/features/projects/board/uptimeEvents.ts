import type { UptimeSpan } from "@uptimehmi/model/managed.ts";
import type { TimedEvent } from "../../../components/EventList.tsx";
import { DAY, tones } from "./health.ts";

function words(span: UptimeSpan, before: UptimeSpan | undefined): string {
  if (span.state === "lost") return "PLC stopped answering";
  if (span.state === "alarm") return "Alarm";
  if (span.state === "error") return "Project failed";
  if (span.state === "stopped") return "Project stopped";
  if (before?.state === "lost") return "PLC answers again";
  return before?.state === "alarm" ? "Alarms ended" : "Project running";
}

/** The latest changes of a project over the last day, newest first. */
export function uptimeEvents(spans: UptimeSpan[], now: number, limit = 4): TimedEvent[] {
  return spans
    .map((span, i) => {
      const before = spans[i - 1];
      // After time nobody watched, nothing is known about what came before.
      const known = before && span.from - before.to < 60_000 ? before : undefined;
      return {
        at: span.from,
        tone: tones[span.state],
        text: words(span, known),
        detail: span.note,
      };
    })
    .filter((event) => event.at > now - DAY)
    .reverse()
    .slice(0, limit);
}
