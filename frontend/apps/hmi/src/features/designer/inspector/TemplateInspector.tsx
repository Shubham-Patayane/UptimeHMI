import { ArrowLeft, Trash2 } from "lucide-react";
import type { Template } from "@uptimehmi/model/screens.ts";
import { InspectorSection } from "./InspectorSection.tsx";
import type { InspectorScope } from "./scope.ts";
import { SizeFields } from "./SizeFields.tsx";

/** Properties of the shared template while it is edited. */
export function TemplateInspector({
  template,
  scope,
}: {
  template: Template;
  scope: InspectorScope;
}) {
  const { pages, page, removeTemplate, resizeScreen, openScope } = scope;
  return (
    <>
      <InspectorSection title="Template size">
        <SizeFields size={template} onChange={resizeScreen} />
        <small>
          Design at your smallest page size. On larger pages, widgets crossing the middle stretch,
          widgets in the right or bottom half keep their distance to that edge, and the rest stay
          put.
        </small>
      </InspectorSection>
      <InspectorSection title="Template actions">
        <small>
          Shown on {pages.filter((p) => p.useTemplate).length} of {pages.length} pages, beneath
          their own widgets.
        </small>
        <button onClick={() => openScope("page")}>
          <ArrowLeft size={14} />
          Back to {page.name || "page"}
        </button>
        <button className="sb-remove" onClick={removeTemplate}>
          <Trash2 size={15} />
          Remove template
        </button>
      </InspectorSection>
    </>
  );
}
