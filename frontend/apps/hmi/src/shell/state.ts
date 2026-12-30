import type { Project, User } from "@uptimehmi/model/protocol.ts";
import type { Value } from "@uptimehmi/model/tags.ts";
import type { Area } from "@uptimehmi/station-client/route.ts";

export type SessionState = {
  user: User | null | undefined;
};

export type LiveTagState = {
  values: Record<string, Value>;
  online: boolean;
  scope: readonly string[] | null;
};

export type ProjectState = {
  id: string | undefined;
  name: string | undefined;
  project: Project | undefined;
  revision: string | undefined;
};

export type ShellState = {
  area: Area;
  session: SessionState;
  liveTags: LiveTagState;
  project: ProjectState;
};

export function emptyShell(area: Area = "panel"): ShellState {
  return {
    area,
    session: { user: undefined },
    liveTags: { values: {}, online: false, scope: null },
    project: { id: undefined, name: undefined, project: undefined, revision: undefined },
  };
}

export function shellProjectName(state: ShellState): string {
  return state.project.name ?? state.project.id ?? "HMI";
}
