import { limits, type Widget } from "@uptimehmi/model/screens.ts";
import { withBehavior } from "../widgetBehavior.ts";
import { InspectorSection } from "./InspectorSection.tsx";
import type { UpdateWidget } from "./scope.ts";

/** A remark for other engineers. Operators never see it. */
export function NotesSection({ widget, onChange }: { widget: Widget; onChange: UpdateWidget }) {
  return (
    <InspectorSection title="Notes">
      <textarea
        className="sb-note-field"
        aria-label="Note for engineers"
        placeholder="For engineers only; operators do not see this"
        rows={3}
        maxLength={limits.note}
        value={widget.behavior?.note ?? ""}
        onChange={(e) => {
          const note = e.target.value.replace(/\s/g, " ");
          onChange(withBehavior(widget, { note: note.trim() && note }), true);
        }}
      />
    </InspectorSection>
  );
}
