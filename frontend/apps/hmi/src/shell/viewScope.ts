import {
  canEngineer,
  type Command,
  type Events,
  type Feed,
  type Project,
  type User,
} from "@uptimehmi/model/protocol.ts";
import { emptySource, type Mapping, type Source } from "@uptimehmi/model/opc.ts";
import type { Sample } from "@uptimehmi/model/records.ts";
import { screenSource, trustedValues } from "@uptimehmi/model/screenValues.ts";
import { sharedSignals } from "@uptimehmi/model/sharedTags.ts";
import type { Tag, Value, Values } from "@uptimehmi/model/tags.ts";
import { virtualSignals } from "@uptimehmi/model/virtual.ts";
import type { ScreenEnv } from "@uptimehmi/screens/stage/draw.tsx";
import { api, managedId } from "@uptimehmi/station-client/connection.ts";
import type { Standby } from "../features/standby/useStandby.ts";
import type { Lang } from "../i18n.ts";
import { restricted, type View } from "./views.ts";

type Signals = {
  source: Source;
  status: Feed["opc"];
  at: number;
  online: boolean;
  values: Values;
  quality: Feed["quality"];
};

/** What the pages of a station show and may do. */
export type ViewScope = {
  user: User;
  lang: Lang;
  online: boolean;
  fullscreen: boolean;
  /** The screen designer is open; it fills the window. */
  designing: boolean;
  /** The designer has this window to itself, without the menu and the bar at the top. */
  ownWindow: boolean;
  active: View;
  pageId: string;
  setPageId: (id: string) => void;
  setDraft: (layout: Project["layout"] | null) => void;
  project: Project;
  revision: string;
  feed: Feed;
  events: Events;
  history: Sample[];
  source: Source;
  values: Values;
  /** Every tag of the project with its live value. `signals` has the OPC UA tags only. */
  catalog: Signals;
  signals: Signals;
  calc: Tag[];
  /** Read-only tags taken from other projects. */
  shared: Tag[];
  mapped: Mapping[];
  alarms: Events["alarms"];
  canOperate: boolean;
  canEdit: boolean;
  running: boolean;
  plcLock: string;
  screenEnv: ScreenEnv;
  bundleId: string;
  send: (command: Command) => Promise<void>;
  save: (patch: Partial<Project>) => Promise<void>;
  write: (id: string, value: Value) => Promise<void>;
  manual?: (id: string, value: Value) => Promise<void>;
  applyPreset?: (index: number) => Promise<void>;
  openPage: (id: string) => void;
  notify: (message: string) => void;
  standby: Standby;
  pickTheme: (key: string) => void;
};

type Options = Pick<
  ViewScope,
  | "user"
  | "lang"
  | "online"
  | "fullscreen"
  | "ownWindow"
  | "pageId"
  | "setPageId"
  | "setDraft"
  | "project"
  | "revision"
  | "feed"
  | "events"
  | "history"
  | "notify"
  | "standby"
  | "pickTheme"
> & { view: View };

/** A name that is safe in a file name and an address. */
const slug = (name: string) =>
  name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40) || "station";

/** Works out, from the latest data of the station, what each page shows and what this user may do. */
export function viewScope({ view, ...given }: Options): ViewScope {
  const { user, online, fullscreen, setPageId, project, revision, feed, events, notify } = given;
  const { run, opc: status, at, plcLock = "", quality } = feed;
  const source = project.opc ?? emptySource;
  const modbusTags = (project.modbus?.tags ?? []) as unknown as Mapping[];
  const values = trustedValues(feed, source, online);
  const signals = { source, status, at, online, values, quality };
  const calc = virtualSignals(project.virtualTags ?? []);
  const mapped = [...source.tags, ...modbusTags];
  const shared = sharedSignals(project.sharedTags ?? []);
  // Every tag picker lists all tags; the OPC UA page and the write path keep the real source.
  const catalog = { ...signals, source: screenSource({ ...project, opc: source }) };
  const canOperate = online && user.role !== "viewer";
  const running = run.status === "running";
  const active = restricted(view, user) ? "screens" : view;

  const designing = !fullscreen && active === "designer";

  async function send(command: Command) {
    try {
      if (!online) throw new Error("Station disconnected");
      await api("command", command);
      if (command.kind === "save") notify("Project published to all panels");
    } catch (error) {
      notify((error as Error).message);
      throw error;
    }
  }
  const save = (patch: Partial<Project>) =>
    send({ kind: "save", project: { ...project, ...patch }, revision });
  const write = async (id: string, value: Value) => {
    await send({ kind: "write", id, value, expected: values[id] });
    const plc = mapped.find((t) => t.id === id);
    if (plc) notify(`Written to PLC · ${plc.label}`);
  };
  const manual = canOperate && !running ? write : undefined;
  const applyPreset =
    manual &&
    ((index: number) => {
      const preset = project.recipes[index];
      return send({ kind: "apply", index, revision }).then(() =>
        notify(`${preset.values ? "Loaded" : "Applied"} ${preset.name}`),
      );
    });
  // The Overview always shows the startup page, so a page link there moves on to the operator screens.
  const openPage = (id: string) => {
    setPageId(id);
    if (active === "overview") location.hash = "screens";
  };
  const screenEnv: ScreenEnv = {
    ...catalog,
    history: given.history,
    layout: project.layout,
    plcLock,
    presets: project.recipes.map((preset) => preset.name),
    alarms: events.alarms,
    role: user.role,
    onApply: applyPreset,
  };
  return {
    ...given,
    active,
    designing,
    ownWindow: designing && given.ownWindow,
    source,
    values,
    catalog,
    signals,
    calc,
    shared,
    mapped,
    alarms: events.alarms.filter((a) => a.clearedAt === null),
    canOperate,
    canEdit: canEngineer(user.role),
    running,
    plcLock,
    screenEnv,
    bundleId: managedId ?? slug(project.name),
    send,
    save,
    write,
    manual,
    applyPreset,
    openPage,
  };
}
