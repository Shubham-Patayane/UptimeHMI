import type { Tag } from "@uptimehmi/model/tags.ts";
import { Trash2 } from "lucide-react";

/** One PLC value of a preset: the tag and the value as typed. */
export type PresetEntry = [id: string, value: string];
export type WritableTag = Pick<Tag, "id" | "label" | "unit" | "type" | "min" | "max">;

type Props = {
  number: number;
  row: PresetEntry;
  writable: WritableTag[];
  /** Tags the preset already sets. */
  used: string[];
  /** The value a tag has now, to start from. */
  current: (id: string) => string;
  onChange: (row: PresetEntry) => void;
  onRemove: () => void;
};

export function PresetRow({
  number,
  row: [id, entry],
  writable,
  used,
  current,
  onChange,
  onRemove,
}: Props) {
  const tag = writable.find((t) => t.id === id);
  return (
    <div className="preset-value">
      <select
        aria-label={`Tag ${number}`}
        value={id}
        onChange={(e) => onChange([e.target.value, current(e.target.value)])}
      >
        {!tag && (
          <option value={id} disabled>
            {id} (unmapped)
          </option>
        )}
        {writable
          .filter((t) => t.id === id || !used.includes(t.id))
          .map((t) => (
            <option key={t.id} value={t.id}>
              {t.label}
              {t.unit && ` (${t.unit})`}
            </option>
          ))}
      </select>
      {tag?.type === "boolean" ? (
        <select
          aria-label={`Value for ${tag.label}`}
          value={entry === "true" ? "true" : "false"}
          onChange={(e) => onChange([id, e.target.value])}
        >
          <option value="true">On</option>
          <option value="false">Off</option>
        </select>
      ) : (
        <input
          aria-label={`Value for ${tag?.label ?? id}`}
          type="number"
          step="any"
          required
          value={entry}
          min={tag?.min}
          max={tag?.max}
          placeholder={tag && `${tag.min} – ${tag.max}`}
          onChange={(e) => onChange([id, e.target.value])}
        />
      )}
      <button
        type="button"
        className="btn danger"
        aria-label={`Remove ${tag?.label ?? id} from the preset`}
        onClick={onRemove}
      >
        <Trash2 />
      </button>
    </div>
  );
}
