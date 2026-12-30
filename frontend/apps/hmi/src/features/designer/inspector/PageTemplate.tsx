import { PanelsTopLeft } from "lucide-react";
import { InspectorSection } from "./InspectorSection.tsx";
import type { InspectorScope } from "./scope.ts";

/** Whether this page shows the shared template. */
export function PageTemplate({ scope }: { scope: InspectorScope }) {
  const { page, template, updatePage, openScope, createTemplate } = scope;
  return (
    <InspectorSection title="Template">
      {template ? (
        <>
          <label className="sb-check">
            <input
              type="checkbox"
              checked={page.useTemplate}
              onChange={(e) => updatePage({ useTemplate: e.target.checked }, "")}
            />
            Show the shared template on this page
          </label>
          {page.useTemplate && (template.width > page.width || template.height > page.height) && (
            <small className="danger">
              This page is smaller than the {template.width} · {template.height} template.
            </small>
          )}
          <button onClick={() => openScope("template")}>
            <PanelsTopLeft size={14} />
            Edit template
          </button>
        </>
      ) : (
        <>
          <small>
            A template holds the header, page links, sidebars and footer that every page shares.
          </small>
          <button onClick={createTemplate}>
            <PanelsTopLeft size={14} />
            Create template from header preset
          </button>
        </>
      )}
    </InspectorSection>
  );
}
