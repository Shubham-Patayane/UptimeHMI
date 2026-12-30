import { Copy, Puzzle, Trash2 } from "lucide-react";
import { limits } from "@uptimehmi/model/screens.ts";
import { AlignTools } from "../canvas/AlignTools.tsx";
import { InspectorSection } from "./InspectorSection.tsx";
import { LayerOptions } from "./LayerOptions.tsx";
import type { InspectorScope } from "./scope.ts";

/** Properties of several selected widgets together. */
export function SelectionInspector({ scope }: { scope: InspectorScope }) {
  const { editable, surface, widgets, components } = scope;
  const { arrange, setLayerOf, duplicate, makeFromSelection, removeWidget } = scope;
  return (
    <>
      <InspectorSection title="Arrange">
        <AlignTools count={editable.length} arrange={arrange} />
        <small>Match width and height copy the primary (last clicked) widget.</small>
      </InspectorSection>
      <InspectorSection title="Position and size">
        <label>
          Layer
          <select
            value={
              editable.every((w) => w.layer === editable[0]?.layer)
                ? (editable[0]?.layer ?? "")
                : ""
            }
            disabled={!editable.length}
            onChange={(e) => setLayerOf(editable, e.target.value)}
          >
            <option value="" disabled>
              Mixed
            </option>
            <LayerOptions layers={surface.layers} />
          </select>
        </label>
        <button
          disabled={!editable.length || components.length >= limits.components}
          onClick={makeFromSelection}
          title="Turn the selection into a reusable component"
        >
          <Puzzle size={14} />
          Make component
        </button>
        <div className="sb-row">
          <button
            disabled={!editable.length || widgets.length >= limits.widgets}
            onClick={duplicate}
            title="Duplicate (Ctrl+D)"
          >
            <Copy size={14} />
            Duplicate
          </button>
          <button
            className="sb-remove"
            aria-label="Remove selected widgets"
            title="Remove selected (Delete)"
            disabled={!editable.length}
            onClick={removeWidget}
          >
            <Trash2 size={15} />
          </button>
        </div>
      </InspectorSection>
    </>
  );
}
