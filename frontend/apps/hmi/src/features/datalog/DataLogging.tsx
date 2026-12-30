import type { User } from "@uptimehmi/model/protocol.ts";
import type { Tag } from "@uptimehmi/model/tags.ts";
import { Empty } from "../../components/Empty.tsx";
import { PcLogging } from "./PcLogging.tsx";
import { ServerLogging } from "./ServerLogging.tsx";
import "./datalog.css";

type Props = { project?: string; signals: Tag[]; opcIds: string[]; user: User };

export function DataLogging({ project, signals, opcIds, user }: Props) {
  if (!project) return <Empty>Data logging works with projects on an UptimeHMI server.</Empty>;
  return (
    <div className="stack">
      <PcLogging project={project} signals={signals} opcIds={opcIds} user={user} />
      <ServerLogging project={project} signals={signals} opcIds={opcIds} user={user} />
    </div>
  );
}
