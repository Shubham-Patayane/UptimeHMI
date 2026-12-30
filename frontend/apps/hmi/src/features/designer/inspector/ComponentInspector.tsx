import { ArrowLeft, Trash2 } from "lucide-react";
import { limits, type Component } from "@uptimehmi/model/screens.ts";
import { countInstances } from "@uptimehmi/screens/layout/components.ts";
import { ComponentParams } from "./ComponentParams.tsx";
import { InspectorSection } from "./InspectorSection.tsx";
import type { InspectorScope } from "./scope.ts";
import { SizeFields } from "./SizeFields.tsx";

/** Properties of the component being edited. */
export function ComponentInspector({
  component,
  scope,
}: {
  component: Component;
  scope: InspectorScope;
}) {
  const {
    current,
    page,
    updatePage,
    updateParams,
    addParam,
    deleteComponent,
    resizeScreen,
    openScope,
  } = scope;
  return (
    <>
      <InspectorSection title="Name">
        <label>
          Component name
          <input
            maxLength={limits.name}
            value={component.name}
            onChange={(e) => updatePage({ name: e.target.value }, "", true)}
          />
        </label>
        <small>
          Used {countInstances(current, component.id)} times. Every instance shows these widgets.
        </small>
      </InspectorSection>
      <ComponentParams component={component} onAdd={addParam} onChange={updateParams} />
      <InspectorSection title="Size">
        <SizeFields size={component} onChange={resizeScreen} />
        <small>Instances scale this design to their own box, keeping its proportions.</small>
      </InspectorSection>
      <InspectorSection title="Component actions">
        <button onClick={() => openScope("page")}>
          <ArrowLeft size={14} />
          Back to {page.name || "page"}
        </button>
        <button className="sb-remove" onClick={deleteComponent}>
          <Trash2 size={15} />
          Remove component
        </button>
      </InspectorSection>
    </>
  );
}
