import { ComponentInspector } from "./ComponentInspector.tsx";
import { InspectorHead } from "./InspectorHead.tsx";
import { PageInspector } from "./PageInspector.tsx";
import type { InspectorScope } from "./scope.ts";
import { SelectionInspector } from "./SelectionInspector.tsx";
import { TemplateInspector } from "./TemplateInspector.tsx";
import { WidgetInspector } from "./WidgetInspector.tsx";

/** The properties of whatever is selected; each kind of selection has its own component. */
function Properties({ scope }: { scope: InspectorScope }) {
  const { multi, selected, component, editedTemplate } = scope;
  if (multi) return <SelectionInspector scope={scope} />;
  if (selected) return <WidgetInspector widget={selected} scope={scope} />;
  if (component) return <ComponentInspector component={component} scope={scope} />;
  if (editedTemplate) return <TemplateInspector template={editedTemplate} scope={scope} />;
  return <PageInspector scope={scope} />;
}

/** The panel at the right of the designer. */
export function DesignerInspector({ scope }: { scope: InspectorScope }) {
  const { selected, widgets, pick, component, editedTemplate } = scope;
  return (
    <aside className="sb-inspector" aria-label="Properties">
      <InspectorHead scope={scope} />
      <div className="sb-width">
        <button
          aria-pressed={!!selected}
          disabled={!widgets.length}
          onClick={() => {
            if (!selected) pick([], null);
          }}
        >
          Widget
        </button>
        <button aria-pressed={!selected} onClick={() => pick([])}>
          {component ? "Component" : editedTemplate ? "Template" : "Page"}
        </button>
      </div>
      <div className="sb-insp-body">
        <Properties scope={scope} />
      </div>
    </aside>
  );
}
