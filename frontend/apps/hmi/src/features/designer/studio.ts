import { parseLayout, type Layout, type Widget } from "@uptimehmi/model/screens.ts";
import type { Tag } from "@uptimehmi/model/tags.ts";
import type { Pane } from "../../components/panes.ts";

/** Side panes of the designer. */
export const panes = {
  tree: { key: "uptimehmi-designer-tree", min: 180, max: 420, initial: 240 },
  inspector: { key: "uptimehmi-designer-inspector", min: 240, max: 480, initial: 296 },
} as const satisfies Record<string, Pane>;

export const zoomSteps = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 2] as const;

// The next preset zoom beyond the current scale, which may sit between presets after Fit.
export function stepZoom(scale: number, direction: 1 | -1): number {
  const next =
    direction > 0
      ? zoomSteps.find((z) => z > scale + 0.001)
      : zoomSteps.findLast((z) => z < scale - 0.001);
  return next ?? (direction > 0 ? zoomSteps.at(-1)! : zoomSteps[0]);
}

// Largest scale, up to 1:1, at which the whole surface fits the room.
export function fitScale(
  size: { width: number; height: number },
  room: { width: number; height: number },
): number {
  if (!room.width) return 1;
  const wide = room.width / size.width;
  const tall = room.height ? room.height / size.height : wide;
  return Math.max(0.05, Math.min(1, wide, tall));
}

// Where a validation problem lives: the whole layout, the template, a page or a component, and maybe one widget.
export type IssueScope = "layout" | "template" | `page:${string}` | `component:${string}`;
export type Issue = { message: string; scope: IssueScope; widget?: string };

function failure(layout: Layout, catalog: Tag[]): string | null {
  try {
    parseLayout(layout, catalog);
    return null;
  } catch (err) {
    return (err as Error).message;
  }
}

// The shared validator stops at its first error. Checking the layout frame first and then each widget on its own
// lets the designer list every widget it would reject and jump straight to it.
export function layoutIssues(layout: Layout, catalog: Tag[]): Issue[] {
  const whole = failure(layout, catalog);
  if (whole === null) return [];
  const frame: Layout = {
    pages: layout.pages.map((p) => ({ ...p, widgets: [] })),
    components: layout.components.map((c) => ({ ...c, widgets: [] })),
    template: layout.template && { ...layout.template, widgets: [] },
  };
  const structural = failure(frame, catalog);
  if (structural !== null) return [{ message: structural, scope: "layout" }];
  const issues: Issue[] = [];
  const check = (scope: IssueScope, widgets: Widget[], alone: (widget: Widget) => Layout) => {
    for (const widget of widgets) {
      const message = failure(alone(widget), catalog);
      if (message !== null) issues.push({ message, scope, widget: widget.id });
    }
  };
  if (layout.template) {
    check("template", layout.template.widgets, (w) => ({
      ...frame,
      template: { ...frame.template!, widgets: [w] },
    }));
  }
  layout.components.forEach((c, i) =>
    check(`component:${c.id}`, c.widgets, (w) => ({
      ...frame,
      components: frame.components.map((f, j) => (j === i ? { ...f, widgets: [w] } : f)),
    })),
  );
  layout.pages.forEach((p, i) =>
    check(`page:${p.id}`, p.widgets, (w) => ({
      ...frame,
      pages: frame.pages.map((f, j) => (j === i ? { ...f, widgets: [w] } : f)),
    })),
  );
  return issues.length ? issues : [{ message: whole, scope: "layout" }];
}

// Pages that some page link or button opens as a pop-up dialog, in page order.
export function dialogTargets(layout: Layout): string[] {
  const all = [
    ...layout.pages,
    ...layout.components,
    ...(layout.template ? [layout.template] : []),
  ].flatMap((s) => s.widgets);
  const targets = new Set(
    all.flatMap((w) =>
      (w.kind === "nav" && w.mode === "dialog") || (w.kind === "button" && w.action === "dialog")
        ? [w.target]
        : w.behavior?.click?.action === "dialog"
          ? [w.behavior.click.target]
          : [],
    ),
  );
  return layout.pages.filter((p) => targets.has(p.id)).map((p) => p.id);
}

/** The widgets with an issue on the page, component or template that is open. */
export const flaggedWidgets = (issues: readonly Issue[], open: string): Set<string> =>
  new Set(issues.flatMap(({ scope, widget }) => (widget && scope === open ? [widget] : [])));
