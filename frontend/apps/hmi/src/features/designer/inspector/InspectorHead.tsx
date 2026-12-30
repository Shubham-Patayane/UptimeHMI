import type { ReactNode } from "react";
import { Boxes, House, PanelsTopLeft, Puzzle } from "lucide-react";
import type { InspectorScope } from "./scope.ts";

function Head({ icon, title, note }: { icon: ReactNode; title: string; note: string }) {
  return (
    <div className="sb-insp-head">
      {icon}
      <strong>{title}</strong>
      <small className="sb-insp-kind">{note}</small>
    </div>
  );
}

/** Names what the properties below belong to. */
export function InspectorHead({ scope }: { scope: InspectorScope }) {
  const { multi, chosen, editable, selected, Icon, component, editedTemplate, surface } = scope;
  if (multi)
    return (
      <Head
        icon={<Boxes size={18} />}
        title={`${chosen.length} widgets selected`}
        note={editable.length < chosen.length ? `${editable.length} editable` : "Selection"}
      />
    );
  if (selected && Icon)
    return (
      <Head
        icon={<Icon size={18} />}
        title={selected.label || selected.kind}
        note={selected.kind}
      />
    );
  const SurfaceIcon = component ? Puzzle : editedTemplate ? PanelsTopLeft : House;
  return (
    <Head
      icon={<SurfaceIcon size={18} />}
      title={surface.name || "Untitled"}
      note={`${surface.width} × ${surface.height}`}
    />
  );
}
