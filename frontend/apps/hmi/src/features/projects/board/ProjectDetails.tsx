import { Bell, Network } from "lucide-react";
import type { ManagedProject } from "@uptimehmi/model/managed.ts";
import { ErrorText } from "../../../components/ErrorText.tsx";
import { EventList } from "../../../components/EventList.tsx";
import { plcSummary, plcTags } from "../plcSummary.ts";
import { ProjectPicture } from "./ProjectPicture.tsx";
import { uptimeEvents } from "./uptimeEvents.ts";

const count = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

/** The open part of a project's row: its start page, what happened, and where to look next. */
export function ProjectDetails({ project, now }: { project: ManagedProject; now: number }) {
  const { id, pages, plcs = [], state, error, uptime = [] } = project;
  const running = state === "running";
  const events = uptimeEvents(uptime, now);
  const facts = [id, count(pages, "page"), count(plcTags(project), "tag")];
  if (running && plcs.length) facts.push(plcSummary(plcs).text);
  const link = (view: string) => ({
    className: "btn",
    href: `/projects/${id}/#${view}`,
    target: "_blank",
    rel: "noreferrer",
  });
  return (
    <div className="project-more">
      {running && <ProjectPicture project={project} />}
      <div className="project-story">
        <ErrorText as="p">{error}</ErrorText>
        {events.length ? <EventList events={events} /> : <p>No changes in the last 24 hours.</p>}
        <p className="project-facts">{facts.join(", ")}</p>
      </div>
      {running && (
        <div className="project-links">
          <a {...link("opc")}>
            <Network />
            {plcs.length ? "Check PLC connection" : "Connect a PLC"}
          </a>
          <a {...link("alarms")}>
            <Bell />
            Show alarms
          </a>
        </div>
      )}
    </div>
  );
}
