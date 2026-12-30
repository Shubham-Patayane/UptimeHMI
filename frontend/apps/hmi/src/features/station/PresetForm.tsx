import { Plus, Save } from "lucide-react";
import { FormButtons } from "../../components/FormButtons.tsx";
import { PresetRow, type PresetEntry, type WritableTag } from "./PresetRow.tsx";

/** A preset being edited: its place in the list (null for a new one), name and PLC values. */
export type PresetDraft = { index: number | null; name: string; rows: PresetEntry[] };

type Props = {
  title: string;
  draft: PresetDraft;
  writable: WritableTag[];
  current: (id: string) => string;
  onChange: (draft: PresetDraft) => void;
  onSubmit: () => void;
  onCancel: () => void;
};

export function PresetForm({
  title,
  draft,
  writable,
  current,
  onChange,
  onSubmit,
  onCancel,
}: Props) {
  const setRows = (rows: PresetEntry[]) => onChange({ ...draft, rows });
  function add() {
    const tag = writable.find((t) => !draft.rows.some(([id]) => id === t.id));
    if (tag) setRows([...draft.rows, [tag.id, current(tag.id)]]);
  }
  return (
    <form
      className="file card-form preset-form"
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit();
      }}
    >
      <h3>{title}</h3>
      <label>
        Preset name
        <input
          maxLength={48}
          required
          value={draft.name}
          onChange={(e) => onChange({ ...draft, name: e.target.value })}
        />
      </label>
      {draft.rows.map((row, i) => (
        <PresetRow
          key={i}
          number={i + 1}
          row={row}
          writable={writable}
          used={draft.rows.map(([id]) => id)}
          current={current}
          onChange={(next) => setRows(draft.rows.map((r, j) => (j === i ? next : r)))}
          onRemove={() => setRows(draft.rows.filter((_, j) => j !== i))}
        />
      ))}
      <FormButtons submit="Save preset" icon={Save} onCancel={onCancel}>
        <button
          type="button"
          className="btn"
          disabled={draft.rows.length >= writable.length}
          onClick={add}
        >
          <Plus />
          Add tag
        </button>
      </FormButtons>
    </form>
  );
}
