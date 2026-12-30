import { Plus, Trash2 } from "lucide-react";
import {
  limits,
  paramPrefix,
  paramTypes,
  type Component,
  type Param,
} from "@uptimehmi/model/screens.ts";
import { InspectorSection } from "./InspectorSection.tsx";
import { paramTypeNames } from "./paramTypes.ts";

type Props = {
  component: Component;
  onAdd: () => void;
  onChange: (next: Param[], typing?: boolean) => void;
};

/** The tags a component asks for, which each instance fills in. */
export function ComponentParams({ component, onAdd, onChange }: Props) {
  return (
    <InspectorSection title="Parameters">
      <small>
        Bind a widget to a parameter instead of a tag; each instance maps the parameter to its own
        tag.
      </small>
      {component.params.map((param, i) => {
        const set = (patch: Partial<Param>, typing = false) =>
          onChange(
            component.params.map((p, j) => (j === i ? { ...p, ...patch } : p)),
            typing,
          );
        return (
          <div key={param.id} className="sb-param">
            <div className="sb-row">
              <input
                aria-label="Parameter name"
                maxLength={limits.label}
                value={param.name}
                onChange={(e) => set({ name: e.target.value }, true)}
              />
              <code>
                {paramPrefix}
                {param.id}
              </code>
              <button
                className="sb-remove"
                aria-label={`Remove parameter ${param.name}`}
                onClick={() => onChange(component.params.filter((p) => p !== param))}
              >
                <Trash2 size={14} />
              </button>
            </div>
            <div className="sb-row">
              <select
                aria-label="Parameter type"
                value={param.type}
                onChange={(e) => {
                  const type = paramTypes.find((t) => t === e.target.value);
                  if (type) set({ type });
                }}
              >
                {paramTypes.map((t) => (
                  <option key={t} value={t}>
                    {paramTypeNames[t]}
                  </option>
                ))}
              </select>
              <label className="sb-check">
                <input
                  type="checkbox"
                  checked={param.writable}
                  onChange={(e) => set({ writable: e.target.checked })}
                />
                Needs a writable tag
              </label>
            </div>
          </div>
        );
      })}
      <button disabled={component.params.length >= limits.params} onClick={onAdd}>
        <Plus size={14} />
        Add parameter
      </button>
    </InspectorSection>
  );
}
