import type { Project } from "@uptimehmi/model/protocol.ts";
import { tags } from "@uptimehmi/model/tags.ts";
import { pageTags } from "@uptimehmi/screens/layout/components.ts";

type View =
  | "overview"
  | "screens"
  | "trends"
  | "alarms"
  | "datalog"
  | "reports"
  | "recipes"
  | "sequences"
  | "logic"
  | "opc"
  | "tags"
  | "designer"
  | "audit"
  | "project";

const plcTags = (project: Project) => [...project.opc.tags, ...(project.modbus?.tags ?? [])];
const catalog = (project: Project) => [
  ...tags.map((tag) => tag.id),
  ...plcTags(project).map((tag) => tag.id),
  ...(project.sharedTags ?? []).map((tag) => tag.id),
  ...(project.virtualTags ?? []).map((tag) => tag.id),
];

/** Tags the visible view displays, and those its editor offers with a live value. Pages stay scoped even when a custom widget omitted its plugin `tags` list. */
export function viewTags(
  view: View,
  project: Project,
  pageId: string,
  pluginTags?: (plugin: string) => readonly string[] | null,
): string[] | null {
  const { layout } = project;
  if (view === "screens" || view === "overview" || view === "designer") {
    const page =
      view === "overview"
        ? layout.pages[0]
        : (layout.pages.find((p) => p.id === pageId) ?? layout.pages[0]);
    if (!page) return null;
    if (view !== "designer") return pageTags(layout, page, pluginTags);
    // The designer also edits components and the template, whether or not this page shows them.
    const shown = [page, ...layout.components, ...(layout.template ? [layout.template] : [])].map(
      (surface) =>
        pageTags(
          layout,
          { ...page, useTemplate: page === surface && page.useTemplate, ...surface },
          pluginTags,
        ),
    );
    return shown.includes(null) ? null : [...new Set(shown.flatMap((ids) => ids ?? []))].sort();
  }
  if (view === "audit" || view === "project") return [];
  const found = new Set<string>();
  if (["trends", "tags", "datalog", "sequences", "logic"].includes(view)) {
    for (const id of catalog(project)) found.add(id);
  } else if (view === "alarms") {
    for (const rule of project.alarms) found.add(rule.tag);
  } else if (view === "opc") {
    for (const tag of [...plcTags(project), ...(project.sharedTags ?? [])]) found.add(tag.id);
  } else if (view === "recipes") {
    found.add("target");
    found.add("speed");
    for (const tag of plcTags(project)) if (tag.writable) found.add(tag.id);
    for (const preset of project.recipes)
      for (const id of Object.keys(preset.values ?? {})) found.add(id);
  } else if (view === "reports") {
    for (const report of project.reports) for (const id of report.tags) found.add(id);
  }
  return [...found].sort();
}
