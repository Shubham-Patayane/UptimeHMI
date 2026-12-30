import { useState } from "react";
import { Copy } from "lucide-react";
import type { ManagedProject } from "@uptimehmi/model/managed.ts";
import type { User } from "@uptimehmi/model/protocol.ts";
import { Empty } from "../../components/Empty.tsx";
import { ErrorText } from "../../components/ErrorText.tsx";
import { PageTitle, type PageName } from "../../components/PageTitle.tsx";
import { SearchBox } from "../../components/SearchBox.tsx";
import { BoardSummary } from "./board/BoardSummary.tsx";
import { serverNow } from "./board/health.ts";
import { UptimeBoard } from "./board/UptimeBoard.tsx";
import { CreateProject } from "./CreateProject.tsx";
import { DeleteProject } from "./DeleteProject.tsx";
import { FirstProject } from "./FirstProject.tsx";
import { ProjectsNotice } from "./ProjectsNotice.tsx";
import type { ProjectList } from "./useProjects.ts";

type Props = PageName & { projects: ProjectList; user: User };

/** The projects of this server: how they run, and buttons to open, design, start, stop and delete them. */
export function ControlRoom({ title, text, projects, user }: Props) {
  const { items = [], disabled, pending, error, clearError, act } = projects;
  const [query, setQuery] = useState("");
  const [deleting, setDeleting] = useState<ManagedProject>();
  const admin = user.role === "admin" || !!user.local;
  const now = serverNow(items);

  async function remove(project: ManagedProject, confirm: string) {
    if (await act({ action: "delete", id: project.id, confirm })) setDeleting(undefined);
  }

  const wanted = query.trim().toLowerCase();
  const visible = items.filter((p) => `${p.name} ${p.id}`.toLowerCase().includes(wanted));
  const local = ["127.0.0.1", "localhost"].includes(location.hostname);
  return (
    <>
      <PageTitle title={title} text={items.length ? undefined : text}>
        <div className="row control-tools">
          {items.length > 0 && (
            <SearchBox label="Find a project" value={query} onChange={setQuery} />
          )}
          <CreateProject projects={projects} user={user} onCreated={() => setQuery("")} />
        </div>
      </PageTitle>
      {items.length > 0 && <BoardSummary projects={items} now={now} />}
      <ProjectsNotice projects={projects} />
      {!deleting && (
        <ErrorText as="div" banner>
          {error}
        </ErrorText>
      )}
      {visible.length > 0 && (
        <UptimeBoard
          projects={visible}
          now={now}
          disabled={disabled}
          act={(command) => void act(command)}
          onDelete={
            admin
              ? (project) => {
                  clearError();
                  setDeleting(project);
                }
              : undefined
          }
        />
      )}
      {items.length > 0 && !visible.length && <Empty>No project has this name.</Empty>}
      {projects.items && !items.length && <FirstProject />}
      {projects.items && (
        <div className="project-help">
          <Copy />
          Copy a panel link for each browser from the ⋯ menu of its project.{" "}
          {local
            ? "These links work on this PC only. Use HTTPS and accounts for other PCs."
            : "Browser panels need a connection to this server."}{" "}
          Remote station PCs are managed separately.
        </div>
      )}
      {deleting && (
        <DeleteProject
          project={deleting}
          pending={pending}
          error={error}
          onDelete={(confirm) => void remove(deleting, confirm)}
          onClose={() => {
            setDeleting(undefined);
            clearError();
          }}
        />
      )}
    </>
  );
}
