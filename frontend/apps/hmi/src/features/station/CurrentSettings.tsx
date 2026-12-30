import type { Preset, Project } from "@uptimehmi/model/protocol.ts";
import type { Values } from "@uptimehmi/model/tags.ts";
import { Camera, Save } from "lucide-react";
import { CardHead } from "../../components/CardHead.tsx";

type Props = {
  presets: Preset[];
  values: Values;
  save: (next: Partial<Project>) => Promise<void>;
};

/** Keeps the simulator's target and speed of this moment as a preset. */
export function CurrentSettings({ presets, values, save }: Props) {
  return (
    <section className="card">
      <CardHead icon={Camera} title="Save current settings" />
      <form
        className="file preset-now"
        onSubmit={async (e) => {
          e.preventDefault();
          const form = e.currentTarget;
          const name = String(new FormData(form).get("name"));
          const record = { name, target: Number(values.target), speed: Number(values.speed) };
          await save({ recipes: [...presets, record] })
            .then(() => form.reset())
            .catch(() => {});
        }}
      >
        <p>
          Keeps what the simulator is set to now as a preset: level target{" "}
          <b>{String(values.target)}%</b>, pump speed <b>{String(values.speed)}%</b>.
        </p>
        <div className="row">
          <label>
            Preset name
            <input name="name" maxLength={48} required />
          </label>
          <button className="btn" disabled={presets.length >= 32}>
            <Save />
            Save as preset
          </button>
        </div>
      </form>
    </section>
  );
}
