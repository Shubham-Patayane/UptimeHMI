import type { ClickAction } from "@uptimehmi/model/behavior.ts";
import type { Page, Widget } from "@uptimehmi/model/screens.ts";
import { withBehavior } from "../widgetBehavior.ts";
import { InspectorSection } from "./InspectorSection.tsx";
import type { UpdateWidget } from "./scope.ts";

const actionText: Record<ClickAction, string> = {
  page: "Open a page",
  dialog: "Open a pop-up",
  trend: "Show the trend",
};

type Props = {
  widget: Widget;
  pages: Page[];
  /** The widget shows a number, which has a trend. */
  numeric: boolean;
  onChange: UpdateWidget;
};

/** What a click on the widget opens. */
export function ActionsSection({ widget, pages, numeric, onChange }: Props) {
  const click = widget.behavior?.click;
  const actions = (Object.keys(actionText) as ClickAction[]).filter(
    (action) => numeric || action !== "trend" || click?.action === "trend",
  );
  return (
    <InspectorSection title="Click action">
      <label>
        On click
        <select
          value={click?.action ?? ""}
          onChange={(e) => {
            const action = actions.find((item) => item === e.target.value);
            const target = action === "trend" ? "" : (click?.target ?? "");
            onChange(withBehavior(widget, { click: action && { action, target } }));
          }}
        >
          <option value="">Nothing</option>
          {actions.map((action) => (
            <option key={action} value={action}>
              {actionText[action]}
            </option>
          ))}
        </select>
      </label>
      {click && click.action !== "trend" && (
        <label>
          Page
          <select
            value={click.target}
            onChange={(e) =>
              onChange(withBehavior(widget, { click: { ...click, target: e.target.value } }))
            }
          >
            <option value="">Select a page</option>
            {pages.map((page) => (
              <option key={page.id} value={page.id}>
                {page.name}
              </option>
            ))}
          </select>
        </label>
      )}
    </InspectorSection>
  );
}
