import {
  acceptsTag,
  isPluginWidget,
  kinds,
  limits,
  taglessKinds,
  type Kind,
  type Widget,
} from "@uptimehmi/model/screens.ts";
import type { Tag } from "@uptimehmi/model/tags.ts";
import { boundWidget, type BoundKind } from "@uptimehmi/screens/layout/createWidget.ts";
import { withBehavior } from "../widgetBehavior.ts";
import { InspectorSection } from "./InspectorSection.tsx";
import type { UpdateWidget } from "./scope.ts";

type Props = { widget: Widget; binding: Tag | undefined; onChange: UpdateWidget };

/** The name of a widget, and a list of the types its tag also fits. */
export function WidgetIdentity({ widget, binding, onChange }: Props) {
  return (
    <InspectorSection title="Name and type">
      <label>
        Label
        <input
          value={widget.label}
          maxLength={limits.label}
          onChange={(e) => onChange({ ...widget, label: e.target.value }, true)}
        />
      </label>
      <label>
        Type
        <select
          aria-label="Widget type"
          value={widget.kind}
          disabled={
            !binding || widget.kind === "pipe" || widget.kind === "nav" || isPluginWidget(widget)
          }
          onChange={(e) => {
            const kind = kinds.find(
              (k): k is BoundKind =>
                k === e.target.value && k !== "pipe" && k !== "custom" && !taglessKinds.includes(k),
            );
            if (!kind || !binding || !acceptsTag(kind, binding)) return;
            const { id, tag, label, layer, x, y, w, h, style } = widget;
            const next = boundWidget({ id, tag, label, layer, x, y, w, h, style }, kind, binding);
            // A new button is a momentary one, which cannot ask first.
            const confirm = widget.behavior?.confirm && kind !== "button";
            onChange(withBehavior(next, { ...widget.behavior, confirm }));
          }}
        >
          {isPluginWidget(widget) && !kinds.includes(widget.kind as Kind) && (
            <option value={widget.kind}>{widget.kind}</option>
          )}
          {kinds
            .filter(
              (k) =>
                k === widget.kind ||
                (k !== "pipe" && k !== "custom" && binding && acceptsTag(k, binding)),
            )
            .map((k) => (
              <option key={k} value={k}>
                {k}
              </option>
            ))}
        </select>
      </label>
    </InspectorSection>
  );
}
