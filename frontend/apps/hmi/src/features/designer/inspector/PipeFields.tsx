import type { Source } from "@uptimehmi/model/opc.ts";
import type { Widget } from "@uptimehmi/model/screens.ts";
import type { Tag } from "@uptimehmi/model/tags.ts";
import { TagOptions } from "@uptimehmi/screens/TagOptions.tsx";
import { ParamOptions } from "./ParamOptions.tsx";
import type { UpdateWidget } from "./scope.ts";

type Props = {
  widget: Extract<Widget, { kind: "pipe" }>;
  source: Source;
  params: Tag[];
  onChange: UpdateWidget;
};

/** The flow tag, color and arrows of a pipe. */
export function PipeFields({ widget, source, params, onChange }: Props) {
  return (
    <>
      <label>
        Flow tag
        <select value={widget.tag} onChange={(e) => onChange({ ...widget, tag: e.target.value })}>
          <option value="">None (static pipe)</option>
          <ParamOptions params={params} accept={() => true} />
          <TagOptions source={source} kind="pipe" />
        </select>
      </label>
      <label>
        Color
        <div className="sb-row">
          <input
            type="color"
            value={widget.color || "#3b82f6"}
            onChange={(e) => onChange({ ...widget, color: e.target.value })}
          />
          {widget.color && (
            <button onClick={() => onChange({ ...widget, color: "" })}>Reset</button>
          )}
        </div>
      </label>
      <label className="sb-check">
        <input
          type="checkbox"
          checked={!!widget.arrows}
          onChange={(e) => {
            const { arrows: _, ...plain } = widget;
            onChange(e.target.checked ? { ...plain, arrows: true } : plain);
          }}
        />
        Direction arrows
      </label>
    </>
  );
}
