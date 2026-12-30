import { useState } from "react";
import type { Preset, Project } from "@uptimehmi/model/protocol.ts";
import type { Value, Values } from "@uptimehmi/model/tags.ts";
import { Plus, SlidersHorizontal } from "lucide-react";
import { CardHead } from "../../components/CardHead.tsx";
import { Empty } from "../../components/Empty.tsx";
import { CurrentSettings } from "./CurrentSettings.tsx";
import { PresetTable } from "./PresetTable.tsx";
import { PresetForm, type PresetDraft } from "./PresetForm.tsx";

type Props = {
  project: Project;
  editable: boolean;
  save: (next: Partial<Project>) => Promise<void>;
  values: Values;
  apply?: (index: number) => Promise<void>;
};

/** The presets of the project: load one, or edit the list. */
export function Presets({ project, editable, save, values, apply }: Props) {
  const presets = project.recipes;
  const writable = [...(project.opc?.tags ?? []), ...(project.modbus?.tags ?? [])].filter(
    (t) => t.writable,
  );
  const [draft, setDraft] = useState<PresetDraft | null>(null);
  const text = (value: Value | undefined) => (value === undefined ? "" : String(value));
  function edit(index: number) {
    const { name, values: stored = {} } = presets[index];
    setDraft({
      index,
      name,
      rows: Object.entries(stored).map(([id, value]) => [id, text(value)]),
    });
  }
  function remove(preset: Preset) {
    if (confirm(`Remove ${preset.name}?`))
      void save({ recipes: presets.filter((item) => item !== preset) }).catch(() => {});
  }
  async function submit() {
    if (!draft) return;
    const entries = draft.rows.map(([id, entry]): [string, Value] => [
      id,
      writable.find((t) => t.id === id)?.type === "boolean" ? entry === "true" : Number(entry),
    ]);
    const old = draft.index === null ? undefined : presets[draft.index];
    const record: Preset = {
      name: draft.name.trim(),
      ...(old?.target !== undefined && { target: old.target, speed: old.speed }),
      ...(entries.length > 0 && { values: Object.fromEntries(entries) }),
    };
    const next =
      draft.index === null
        ? [...presets, record]
        : presets.map((r, i) => (i === draft.index ? record : r));
    await save({ recipes: next })
      .then(() => setDraft(null))
      .catch(() => {});
  }
  return (
    <div className="stack">
      <section className="card">
        <CardHead
          icon={SlidersHorizontal}
          title="Saved presets"
          count={presets.length}
          note="Every PLC value is checked first. If one is refused, nothing is written."
        >
          {editable && writable.length > 0 && (
            <button
              className="btn primary"
              disabled={!!draft || presets.length >= 32}
              onClick={() => setDraft({ index: null, name: "", rows: [] })}
            >
              <Plus />
              New PLC preset
            </button>
          )}
        </CardHead>
        {draft && (
          <PresetForm
            title={draft.index === null ? "New PLC preset" : `Edit ${presets[draft.index]?.name}`}
            draft={draft}
            writable={writable}
            current={(id) => text(values[id])}
            onChange={setDraft}
            onSubmit={() => void submit()}
            onCancel={() => setDraft(null)}
          />
        )}
        {presets.length > 0 ? (
          <PresetTable
            presets={presets}
            tags={writable}
            editing={!!draft}
            edit={editable && writable.length > 0 ? edit : undefined}
            remove={editable ? remove : undefined}
            apply={apply && ((index) => void apply(index).catch(() => {}))}
          />
        ) : (
          <Empty>
            No presets yet. A preset sets the simulator's target and speed, writes tag values to the
            PLC, or both.
          </Empty>
        )}
      </section>
      {editable && <CurrentSettings presets={presets} values={values} save={save} />}
    </div>
  );
}
