import type { ClientJob, ClientPc } from "@uptimehmi/model/managed.ts";

/** What a client PC logs of a project, in words. */
export function loggingText({ logging }: ClientJob, online: boolean) {
  if (!logging) return "—";
  if (!logging.enabled) return "Off";
  if (logging.cover)
    return logging.cover.error
      ? `Server cannot log in its place · ${logging.cover.error}`
      : `Server logs in its place · ${logging.cover.rows} rows`;
  if (!online) return "Stopped";
  return logging.state === "logging" ? "On the PC" : `On the PC · ${logging.state}`;
}

/** Whether the PC or the server runs the sequences, in words. */
export function sequencesText({ sequences }: ClientJob) {
  if (!sequences) return "—";
  if (sequences.takeover?.holding)
    return sequences.takeover.offer
      ? "Server in control · waits for a decision"
      : "Server in control";
  if (sequences.run === "unknown") return "No contact · manual PLC writes are blocked";
  return sequences.run === "running" ? "Running on the PC" : "Ready on the PC";
}

export function clientState(client: ClientPc) {
  if (client.online) return { className: "operator", label: "Connected" };
  return client.projects.some((job) => job.logging?.cover || job.sequences?.takeover?.holding)
    ? { className: "covered", label: "Lost · server covers" }
    : { className: "lost", label: "Lost" };
}
