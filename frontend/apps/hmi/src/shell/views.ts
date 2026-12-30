import {
  Bell,
  Braces,
  ChartSpline,
  DraftingCompass,
  FileChartColumn,
  FileClock,
  FolderOpen,
  HardDriveDownload,
  LayoutDashboard,
  MonitorPlay,
  Network,
  SlidersHorizontal,
  Tags,
  Workflow,
} from "lucide-react";
import { canEngineer, type User } from "@uptimehmi/model/protocol.ts";
import { parseRoute } from "@uptimehmi/station-client/route.ts";

// Presets were called recipes: projects, addresses and the API keep that name, so old ones work.
export const views = {
  overview: ["overview", LayoutDashboard],
  screens: ["screens", MonitorPlay],
  trends: ["historian", ChartSpline],
  alarms: ["alarms", Bell],
  datalog: ["dataLogging", HardDriveDownload],
  reports: ["reports", FileChartColumn],
  recipes: ["recipes", SlidersHorizontal],
  sequences: ["sequences", Workflow],
  logic: ["logic", Braces],
  opc: ["opc", Network],
  tags: ["tags", Tags],
  designer: ["designer", DraftingCompass],
  audit: ["activity", FileClock],
  project: ["project", FolderOpen],
} as const;

export type View = keyof typeof views;
/** `#runtime` is the full-screen operator view: the operator screens without the engineering shell. */
export const runtimeHash = "runtime";

/** `#designer-window` is the screen designer alone, for a window of its own; a page id may follow it. */
const designerWindow = /^#designer-window(?::([\w-]+))?$/;
export const designerWindowHash = (pageId: string) => `designer-window:${pageId}`;
export const inDesignerWindow = () => designerWindow.test(location.hash);
/** The screen page the address starts on, or "" for the startup page. */
export const pageInAddress = () => designerWindow.exec(location.hash)?.[1] ?? "";

export const readRoute = () => parseRoute(location.pathname, location.hash, views);

export const currentView = (): View => {
  const view = readRoute().view;
  return Object.hasOwn(views, view) ? (view as View) : "overview";
};

export const restricted = (key: View, user: User) =>
  (!canEngineer(user.role) && (key === "designer" || key === "opc")) ||
  // Logging is set up on the server, so this PC's own screens cannot show it.
  (key === "datalog" && (user.role === "viewer" || !!user.thisPc));
