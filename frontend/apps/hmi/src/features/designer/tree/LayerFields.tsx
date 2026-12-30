import { ArrowDown, ArrowUp, Trash2 } from "lucide-react";
import { limits, type Layer } from "@uptimehmi/model/screens.ts";
import type { Tag } from "@uptimehmi/model/tags.ts";

type Props = {
  layer: Layer;
  /** Place in the paint order, and how many layers there are. */
  index: number;
  count: number;
  /** On/off tags that can show or hide the layer. */
  switches: Tag[];
  onChange: (patch: Partial<Layer>, typing?: boolean) => void;
  onMove: (gap: number) => void;
  onRemove: () => void;
};

/** The name, visibility and order of one layer. */
export function LayerFields({ layer, index, count, switches, onChange, onMove, onRemove }: Props) {
  return (
    <div className="sb-tree-layer-edit">
      <input
        aria-label="Layer name"
        value={layer.name}
        maxLength={limits.name}
        onChange={(e) => onChange({ name: e.target.value }, true)}
      />
      <select
        aria-label={`When ${layer.name} shows`}
        value={layer.tag}
        onChange={(e) => onChange({ tag: e.target.value })}
      >
        <option value="">Always shown</option>
        {switches.map((t) => (
          <option key={t.id} value={t.id}>
            Only while {t.label} is on
          </option>
        ))}
      </select>
      <div className="sb-row">
        <button
          aria-label="Move layer up"
          title="Paint above"
          disabled={index === count - 1}
          onClick={() => onMove(index + 2)}
        >
          <ArrowUp size={13} />
        </button>
        <button
          aria-label="Move layer down"
          title="Paint below"
          disabled={!index}
          onClick={() => onMove(index - 1)}
        >
          <ArrowDown size={13} />
        </button>
        <button
          className="sb-remove"
          aria-label="Remove layer"
          disabled={count === 1}
          onClick={onRemove}
        >
          <Trash2 size={13} />
        </button>
      </div>
    </div>
  );
}
