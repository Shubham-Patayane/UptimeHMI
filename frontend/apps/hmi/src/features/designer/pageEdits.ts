import {
  baseLayer,
  blankPage,
  limits,
  type Component,
  type Layout,
  type Page,
  type Param,
} from "@uptimehmi/model/screens.ts";
import { newId } from "@uptimehmi/model/newId.ts";
import {
  countInstances,
  removeComponent,
  syncBindings,
} from "@uptimehmi/screens/layout/components.ts";
import { refit } from "@uptimehmi/screens/layout/boxes.ts";
import { insertAt, reshape } from "@uptimehmi/screens/layout/design.ts";
import { templateFromPreset } from "@uptimehmi/screens/layout/templates.ts";
import type { DesignerScope } from "./DesignerToolbar.tsx";
import type { InspectorScope } from "./inspector/scope.ts";
import { duplicatePage, nextPageName } from "./pages.ts";

type Options = Pick<InspectorScope, "change" | "updatePage"> & {
  current: Layout;
  page: Page;
  /** What the canvas edits, in the shape of a page. */
  surface: Page;
  component: Component | undefined;
  /** Moves the canvas to a page, a component or the template. */
  openSurface: (next: DesignerScope) => void;
};

/** Edits of pages, components and the template. Each one is a single undo step. */
export function pageEdits({
  current,
  page,
  surface,
  component,
  change,
  updatePage,
  openSurface,
}: Options) {
  const { pages, components } = current;
  const { widgets } = surface;

  function addPage(copy: boolean) {
    const next = copy ? duplicatePage(pages, page) : blankPage(newId(), nextPageName(pages));
    openSurface("page");
    change({ ...current, pages: [...pages, next] }, next.id, "");
  }

  function removePage() {
    if (
      page.widgets.length &&
      !window.confirm(`Remove “${page.name}” and all its widgets from this draft?`)
    )
      return;
    const remaining = pages.filter((p) => p !== page);
    change({ ...current, pages: remaining }, remaining[0].id, "");
  }

  function movePage(gap: number) {
    change({ ...current, pages: insertAt(pages, page, gap) });
  }

  function addComponent() {
    if (components.length >= limits.components) return;
    let n = components.length + 1;
    while (components.some((c) => c.name.toLowerCase() === `component ${n}`)) n++;
    const [width, height] = [320, 200];
    const next: Component = {
      id: newId(),
      name: `Component ${n}`,
      width,
      height,
      params: [],
      layers: [{ ...baseLayer }],
      widgets: [],
    };
    openSurface(`component:${next.id}`);
    change({ ...current, components: [...components, next] }, page.id, "");
  }

  function updateParams(next: Param[], typing = false) {
    if (!component) return;
    change(syncBindings(current, { ...component, params: next }), page.id, "", typing);
  }

  function addParam() {
    if (!component || component.params.length >= limits.params) return;
    let n = component.params.length + 1;
    while (component.params.some((p) => p.id === `p${n}`)) n++;
    updateParams([
      ...component.params,
      { id: `p${n}`, name: `Parameter ${n}`, type: "number", writable: false },
    ]);
  }

  function deleteComponent() {
    if (!component) return;
    const uses = countInstances(current, component.id);
    if (
      uses &&
      !window.confirm(
        `Remove “${component.name}” and its ${uses} instance${uses === 1 ? "" : "s"} from this draft?`,
      )
    )
      return;
    openSurface("page");
    change(removeComponent(current, component.id), page.id, "");
  }

  function createTemplate() {
    openSurface("template");
    change({ ...current, template: templateFromPreset(pages, "Plant") }, page.id, "");
  }

  function removeTemplate() {
    if (!window.confirm("Remove the template from every page in this draft?")) return;
    openSurface("page");
    change({ ...current, template: null }, page.id, "");
  }

  // Components may be as small as one widget; pages and the template keep the screen limits.
  function resizeScreen(width: number, height: number) {
    if (!Number.isInteger(width) || !Number.isInteger(height)) return;
    const { screenWidth, screenHeight, minSize } = limits;
    const [minWidth, minHeight] = component
      ? [minSize, minSize]
      : [screenWidth.min, screenHeight.min];
    if (
      width < minWidth ||
      width > screenWidth.max ||
      height < minHeight ||
      height > screenHeight.max
    )
      return;
    const size = { width, height };
    updatePage(
      { ...size, widgets: widgets.map((w) => reshape(w, refit(surface, size, w))) },
      "",
      true,
    );
  }

  return {
    addPage,
    removePage,
    movePage,
    addComponent,
    updateParams,
    addParam,
    deleteComponent,
    createTemplate,
    removeTemplate,
    resizeScreen,
  };
}
