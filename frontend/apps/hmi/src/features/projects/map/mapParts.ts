import type { ClientPc, ManagedPlc, ManagedProject } from "@uptimehmi/model/managed.ts";
import { stateLabels } from "../projectStates.ts";

/** Green: works. Red: needs someone. Grey: not in use. */
export type Tone = "ok" | "bad" | "off";

/** One box on the map. */
export type MapPart = {
  key: string;
  name: string;
  note: string;
  tone: Tone;
  /** The project it belongs to; pointing at it brings out that project's lines. */
  project?: string;
  /** Its project in words, for a PLC. */
  owner?: string;
  href?: string;
  title?: string;
};
export type Wire = { from: string; to: string; tone: Tone; project?: string };
export type SystemParts = {
  panels: MapPart[];
  server: MapPart;
  projects: MapPart[];
  plcs: MapPart[];
  wires: Wire[];
};

const running = (project: ManagedProject) => project.state === "running";
const count = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

/** The PLCs that do not answer, with their projects. */
export const silentPlcs = (projects: ManagedProject[]) =>
  projects
    .filter(running)
    .flatMap((project) =>
      (project.plcs ?? [])
        .filter((plc) => plc.state === "retrying")
        .map((plc) => ({ project, plc })),
    );

function clientPart(client: ClientPc): MapPart {
  return {
    key: `pc ${client.id}`,
    name: client.name,
    note: client.online ? "Client PC, connected" : "Client PC, no contact",
    tone: client.online ? "ok" : "bad",
  };
}

function projectPart(project: ManagedProject): MapPart {
  const { id, name, state, pages, panels } = project;
  return {
    key: `project ${id}`,
    name,
    note: running(project)
      ? `${count(pages, "page")}, ${count(panels, "panel")}`
      : stateLabels[state],
    tone: running(project) ? "ok" : state === "error" ? "bad" : "off",
    project: id,
    href: running(project) ? `/projects/${id}/#screens` : "#control-room",
    title: running(project) ? `Open the panel of ${name}` : `Find ${name} in the control room`,
  };
}

function plcNote(plc: ManagedPlc): [string, Tone] {
  if (plc.state === "online") return [count(plc.tags, "tag"), "ok"];
  if (plc.state === "retrying") return ["Not answering", "bad"];
  return [plc.state === "connecting" ? "Connecting…" : "Not connected", "off"];
}

function plcPart(project: ManagedProject, plc: ManagedPlc): MapPart {
  const [note, tone] = running(project) ? plcNote(plc) : (["Not in use", "off"] as const);
  return {
    key: `plc ${project.id} ${plc.kind} ${plc.address} ${plc.name}`,
    name: plc.name,
    note,
    tone,
    project: project.id,
    owner: project.name,
    href: running(project) ? `/projects/${project.id}/#opc` : "#control-room",
    title: plc.address,
  };
}

/** The boxes and lines of the map: who watches the server, what it runs and which PLCs that reads. */
export function systemParts(list: ManagedProject[], clients: ClientPc[]): SystemParts {
  const items = [...list].sort((a, b) => a.id.localeCompare(b.id, undefined, { numeric: true }));
  const connected = items.reduce((sum, project) => sum + project.panels, 0);
  const server: MapPart = {
    key: "server",
    name: "This server",
    note: `${items.filter(running).length} running`,
    tone: "ok",
  };
  const panels: MapPart[] = [
    ...clients.map(clientPart),
    {
      key: "panels",
      name: "Browser panels",
      note: connected ? `${connected} connected` : "None connected",
      tone: connected ? "ok" : "off",
    },
  ];
  const projects = items.map(projectPart);
  const plcs = items.flatMap((project) => (project.plcs ?? []).map((plc) => plcPart(project, plc)));
  return {
    panels,
    server,
    projects,
    plcs,
    wires: [
      ...panels.map(({ key, tone }) => ({ from: key, to: server.key, tone })),
      ...projects.map(({ key, tone, project }) => ({ from: server.key, to: key, tone, project })),
      ...plcs.map(({ key, tone, project }) => ({
        from: `project ${project}`,
        to: key,
        tone,
        project,
      })),
    ],
  };
}
