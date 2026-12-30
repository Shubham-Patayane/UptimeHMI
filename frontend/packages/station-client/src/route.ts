/** UptimeHMI shell routes: projects list, operator panel, and screen designer. */

export type Area = "projects" | "panel" | "designer";

export type ShellRoute = {
  area: Area;
  projectId: string | undefined;
  view: string;
  runtime: boolean;
};

const PROJECT = /^\/projects\/([a-z0-9_-]+)(?:\/(panel|designer))?\/?$/;
const STANDALONE = /^\/(?:(panel|designer))?\/?$/;

export function projectIdFromPath(pathname: string): string | undefined {
  return PROJECT.exec(pathname)?.[1];
}

export function stationBaseFromPath(pathname: string): string {
  const id = projectIdFromPath(pathname);
  return id ? `/projects/${id}` : "";
}

function pathArea(pathname: string): Area | undefined {
  if (pathname === "/projects" || pathname === "/projects/") return "projects";
  const project = PROJECT.exec(pathname);
  if (project?.[2] === "designer" || pathname === "/designer" || pathname === "/designer/")
    return "designer";
  if (project || STANDALONE.test(pathname)) return "panel";
  return undefined;
}

/** Hash views stay in charge so `/projects/north/#designer` and `/#runtime` keep working. */
export function parseRoute(
  pathname: string,
  hash: string,
  views: Readonly<Record<string, unknown>>,
): ShellRoute {
  const projectId = projectIdFromPath(pathname);
  const key = hash.startsWith("#") ? hash.slice(1) : hash;
  const runtime = key === "runtime";
  const listed = pathArea(pathname);
  if (listed === "projects")
    return { area: "projects", projectId: undefined, view: "overview", runtime: false };
  const own = /^designer-window(:|$)/.test(key);
  if (key === "designer" || own || (listed === "designer" && !key)) {
    return { area: "designer", projectId, view: "designer", runtime: false };
  }
  const view = runtime ? "screens" : Object.hasOwn(views, key) ? key : "overview";
  return { area: listed === "designer" ? "designer" : "panel", projectId, view, runtime };
}
