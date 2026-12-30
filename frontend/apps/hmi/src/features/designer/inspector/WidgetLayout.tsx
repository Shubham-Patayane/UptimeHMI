import { BringToFront, Copy, SendToBack, Trash2 } from "lucide-react";
import { limits, type Widget } from "@uptimehmi/model/screens.ts";
import { insertAt } from "@uptimehmi/screens/layout/design.ts";
import { BoxFields } from "./BoxFields.tsx";
import { InspectorSection } from "./InspectorSection.tsx";
import { LayerOptions } from "./LayerOptions.tsx";
import type { InspectorScope } from "./scope.ts";

/** Where a widget is, its layer, and what it is painted above. */
export function WidgetLayout({ widget, scope }: { widget: Widget; scope: InspectorScope }) {
  const { surface, widgets, index, updateWidget, updatePage, duplicate, removeWidget } = scope;
  return (
    <InspectorSection title="Position and size">
      <BoxFields widget={widget} surface={surface} onChange={updateWidget} />
      <label>
        Layer
        <select
          value={widget.layer}
          onChange={(e) => updateWidget({ ...widget, layer: e.target.value })}
        >
          <LayerOptions layers={surface.layers} />
        </select>
      </label>
      <div className="sb-width">
        <button
          disabled={index === widgets.length - 1}
          title="Paint above the rest of its layer"
          onClick={() =>
            updatePage({ widgets: insertAt(widgets, widget, widgets.length) }, widget.id)
          }
        >
          <BringToFront size={14} />
          To front
        </button>
        <button
          disabled={!index}
          title="Paint below the rest of its layer"
          onClick={() => updatePage({ widgets: insertAt(widgets, widget, 0) }, widget.id)}
        >
          <SendToBack size={14} />
          To back
        </button>
      </div>
      <div className="sb-row">
        <button
          disabled={widgets.length >= limits.widgets}
          onClick={duplicate}
          title="Duplicate (Ctrl+D)"
        >
          <Copy size={14} />
          Duplicate
        </button>
        <button
          className="sb-remove"
          aria-label="Remove widget"
          title="Remove widget (Delete)"
          onClick={removeWidget}
        >
          <Trash2 size={15} />
        </button>
      </div>
    </InspectorSection>
  );
}
