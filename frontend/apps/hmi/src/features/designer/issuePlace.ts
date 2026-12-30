import type { Layout } from "@uptimehmi/model/screens.ts";
import type { Issue } from "./studio.ts";

/** The name of the page, component or template an issue is in. */
export function issuePlace({ scope }: Issue, { pages, components }: Layout): string {
  if (scope === "layout") return "Layout";
  if (scope === "template") return "Template";
  if (scope.startsWith("page:")) return pages.find((p) => `page:${p.id}` === scope)?.name || "Page";
  return components.find((c) => `component:${c.id}` === scope)?.name || "Component";
}
