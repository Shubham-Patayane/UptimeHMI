import { useMemo } from "react";
import type { User } from "@uptimehmi/model/protocol.ts";
import { ErrorText } from "../../../components/ErrorText.tsx";
import { PageTitle, type PageName } from "../../../components/PageTitle.tsx";
import { ClientsPanel } from "../ClientsPanel.tsx";
import { CreateProject } from "../CreateProject.tsx";
import { FirstProject } from "../FirstProject.tsx";
import { ProjectsNotice } from "../ProjectsNotice.tsx";
import { useClients } from "../useClients.ts";
import type { ProjectList } from "../useProjects.ts";
import { systemParts } from "./mapParts.ts";
import { MapView } from "./MapView.tsx";
import { SilentPlcs } from "./SilentPlcs.tsx";

type Props = PageName & {
  projects: ProjectList;
  user: User;
  expire: () => void;
  /** Runs after a project was created here. */
  onCreated: () => void;
};

/** The first page of the server: everything it runs and is connected to, at a glance. */
export function SystemMap({ title, text, projects, user, expire, onCreated }: Props) {
  const { items } = projects;
  const pcs = useClients(expire);
  const parts = useMemo(
    () => (items ? systemParts(items, pcs.clients) : undefined),
    [items, pcs.clients],
  );
  return (
    <>
      <PageTitle title={title} text={text}>
        <CreateProject projects={projects} user={user} onCreated={onCreated} />
      </PageTitle>
      <ProjectsNotice projects={projects} />
      {items && <SilentPlcs projects={items} />}
      {parts && (items?.length ? <MapView parts={parts} /> : <FirstProject />)}
      {!pcs.clients.length && (
        <ErrorText as="div" banner>
          {pcs.error}
        </ErrorText>
      )}
      <ClientsPanel {...pcs} />
    </>
  );
}
