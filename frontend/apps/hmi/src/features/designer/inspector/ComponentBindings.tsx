import { Pencil } from "lucide-react";
import { writesPlc } from "@uptimehmi/model/opc.ts";
import { bindingAccepts, type Component, type Widget } from "@uptimehmi/model/screens.ts";
import type { Tag } from "@uptimehmi/model/tags.ts";
import { bindByPrefix } from "@uptimehmi/screens/layout/components.ts";
import { ParamOptions } from "./ParamOptions.tsx";
import { paramTypeNames } from "./paramTypes.ts";
import type { UpdateWidget } from "./scope.ts";

type Props = {
  widget: Extract<Widget, { kind: "component" }>;
  /** The component this widget shows, or undefined when it was deleted. */
  definition: Component | undefined;
  catalog: Tag[];
  published: Tag[];
  params: Tag[];
  prefix: string;
  setPrefix: (next: string) => void;
  onEdit: (id: string) => void;
  onChange: UpdateWidget;
};

/** Which tag each parameter of a placed component shows. */
export function ComponentBindings({
  widget,
  definition,
  catalog,
  published,
  params,
  prefix,
  setPrefix,
  onEdit,
  onChange,
}: Props) {
  return (
    <>
      {definition ? (
        <div className="sb-row">
          <small>
            {definition.name} · {definition.width} · {definition.height}
          </small>
          <button onClick={() => onEdit(definition.id)}>
            <Pencil size={14} />
            Edit component
          </button>
        </div>
      ) : (
        <small className="danger">This component no longer exists.</small>
      )}
      {definition && !definition.params.length && <small>This component has no parameters.</small>}
      {definition?.params.map((param) => {
        const bound = catalog.find(
          (t) => t.id === widget.bindings[param.id] && bindingAccepts(param, t),
        );
        return (
          <label key={param.id}>
            {param.name}
            <select
              value={widget.bindings[param.id] ?? ""}
              onChange={(e) =>
                onChange({
                  ...widget,
                  bindings: { ...widget.bindings, [param.id]: e.target.value },
                })
              }
            >
              {!bound && (
                <option value={widget.bindings[param.id] ?? ""} disabled>
                  Choose a tag
                </option>
              )}
              <ParamOptions params={params} accept={(t) => bindingAccepts(param, t)} />
              {published
                .filter((t) => bindingAccepts(param, t))
                .map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.label}
                    {t.unit && ` (${t.unit})`}
                    {"node" in t && ` · ${String(t.node)}`}
                    {writesPlc(t) && " · PLC"}
                  </option>
                ))}
            </select>
            <small>
              {paramTypeNames[param.type]}
              {param.writable && " · needs a writable tag"}
            </small>
          </label>
        );
      })}
      {!!definition?.params.length && (
        <form
          className="sb-row"
          onSubmit={(e) => {
            e.preventDefault();
            onChange({
              ...widget,
              bindings: bindByPrefix(definition.params, catalog, prefix.trim(), widget.bindings),
            });
          }}
        >
          <input
            aria-label="Tag prefix"
            placeholder="Tag prefix, e.g. m2_"
            value={prefix}
            onChange={(e) => setPrefix(e.target.value)}
          />
          <button disabled={!prefix.trim()}>Bind by prefix</button>
        </form>
      )}
      {!!definition?.params.length && (
        <small>
          Bind by prefix picks the tag named prefix + parameter id, e.g. m2_ + speed → m2_speed.
        </small>
      )}
    </>
  );
}
