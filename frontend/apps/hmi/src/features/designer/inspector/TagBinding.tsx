import { writesPlc, type Source } from "@uptimehmi/model/opc.ts";
import { acceptsTag, paramPrefix, type Widget } from "@uptimehmi/model/screens.ts";
import type { Tag } from "@uptimehmi/model/tags.ts";
import { TagOptions, originLabel } from "@uptimehmi/screens/TagOptions.tsx";
import { ParamOptions } from "./ParamOptions.tsx";
import type { UpdateWidget } from "./scope.ts";

type Props = {
  widget: Extract<Widget, { tag: string }>;
  binding: Tag | undefined;
  catalog: Tag[];
  params: Tag[];
  source: Source;
  onChange: UpdateWidget;
};

/** The tag a widget shows or writes, and where that tag comes from. */
export function TagBinding({ widget, binding, catalog, params, source, onChange }: Props) {
  return (
    <>
      <label>
        Tag binding
        <select
          value={widget.tag}
          onChange={(e) => {
            const tag = catalog.find((t) => t.id === e.target.value);
            if (!tag) return;
            const automatic = !binding || widget.label === binding.label;
            onChange({
              ...widget,
              tag: tag.id,
              label: automatic ? tag.label : widget.label,
            });
          }}
        >
          {!binding && (
            <option disabled value={widget.tag}>
              Binding unavailable
            </option>
          )}
          {widget.kind === "button" && widget.action === "write" ? (
            catalog
              .filter((t) => t.writable)
              .map((t) => (
                <option key={t.id} value={t.id}>
                  {t.label}
                  {t.unit && ` (${t.unit})`}
                  {writesPlc(t) && " · PLC"}
                </option>
              ))
          ) : (
            <>
              <ParamOptions params={params} accept={(t) => acceptsTag(widget.kind, t)} />
              <TagOptions source={source} kind={widget.kind} />
            </>
          )}
        </select>
      </label>
      {binding?.id.startsWith(paramPrefix) ? (
        <div className="sb-binding">
          <strong>Component parameter</strong> · Each instance binds {binding.label} to its own tag.
          <code>{binding.id}</code>
        </div>
      ) : binding ? (
        <div className="sb-binding">
          <strong>{originLabel(binding, source)}</strong> ·{" "}
          {binding.type === "number"
            ? `${binding.min} – ${binding.max} ${binding.unit}`
            : "On / Off"}
          {writesPlc(binding) && " · HMI writes go to the PLC"}
          <code>{"node" in binding ? String(binding.node) : binding.id}</code>
        </div>
      ) : (
        <small className="danger">Select a compatible tag.</small>
      )}
    </>
  );
}
