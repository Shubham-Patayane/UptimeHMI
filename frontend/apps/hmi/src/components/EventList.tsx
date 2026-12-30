import { clock, stamp } from "@uptimehmi/model/time.ts";
import { StatusLabel } from "./StatusLabel.tsx";
import type { Tone } from "./tones.ts";
import "./eventList.css";

export type TimedEvent = { at: number; tone: Tone; text: string; detail?: string };

/** What happened and when, one line each. */
export function EventList({ events }: { events: TimedEvent[] }) {
  return (
    <ol className="event-list">
      {events.map((event) => (
        <li key={`${event.at} ${event.text}`}>
          <time dateTime={new Date(event.at).toISOString()} title={stamp(event.at)}>
            {clock(event.at)}
          </time>
          <StatusLabel tone={event.tone} label={event.text}>
            {event.detail}
          </StatusLabel>
        </li>
      ))}
    </ol>
  );
}
