import type { DesignerScope } from "./DesignerToolbar.tsx";
import type { Component, Layout, Page, Template } from "@uptimehmi/model/screens.ts";
import type { Draft } from "@uptimehmi/screens/layout/draft.ts";

export function draftState(history: Draft | null, layout: Layout) {
  const dirty = !!history && history.base !== JSON.stringify(history.present.layout);
  const changed = !!history && history.base !== JSON.stringify(layout);
  const conflict = dirty && changed;
  // A clean undo stack must never replay edits over a newer published layout.
  const draft = changed && !dirty ? null : history;
  const current = draft?.present.layout ?? layout;
  return { dirty, changed, conflict, draft, current };
}

/** Components and the template are edited through the same page-shaped surface as pages. */
export function editedSurface(
  page: Page,
  component: Component | undefined,
  template: Template | null,
): Page {
  if (component) return { ...component, scaling: "fixed", useTemplate: false };
  if (template)
    return { ...template, id: "template", name: "Template", scaling: "fixed", useTemplate: false };
  return page;
}

/** The layout after a change to the edited page, component or template. */
export function withSurfaceLayout({
  current,
  surface,
  patch,
  component,
  editedTemplate,
  page,
}: {
  current: Layout;
  surface: Page;
  patch: Partial<Page>;
  component: Layout["components"][number] | undefined;
  editedTemplate: Layout["template"];
  page: Page;
}): Layout {
  if (component) {
    const { name, width, height, layers, widgets } = { ...surface, ...patch };
    const next = { ...component, name, width, height, layers, widgets };
    return {
      ...current,
      components: current.components.map((item) => (item === component ? next : item)),
    };
  }
  if (editedTemplate) {
    const { width, height, layers, widgets } = { ...surface, ...patch };
    return { ...current, template: { width, height, layers, widgets } };
  }
  return {
    ...current,
    pages: current.pages.map((item) => (item === page ? { ...item, ...patch } : item)),
  };
}

/**
 * What the canvas edits: a page, one component or the shared template. Undo may remove the component
 * or template that is open; the canvas then falls back to the page.
 */
export function editedPart(scope: DesignerScope, { components, template }: Layout) {
  const component = scope.startsWith("component:")
    ? components.find((c) => `component:${c.id}` === scope)
    : undefined;
  const editedTemplate = scope === "template" ? template : null;
  const editing: DesignerScope = component || editedTemplate ? scope : "page";
  return { component, editedTemplate, editing };
}
