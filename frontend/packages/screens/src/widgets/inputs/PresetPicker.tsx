import { useState } from "react";
import type { Widget } from "@uptimehmi/model/screens.ts";

/** Chooses a preset and loads it. */
export function PresetPicker({
  widget,
  presets,
  apply,
}: {
  widget: Extract<Widget, { kind: "recipe" }>;
  presets: readonly string[];
  apply?: (index: number) => Promise<void>;
}) {
  const [choice, setChoice] = useState(0);
  const [pending, setPending] = useState(false);
  const index = choice < presets.length ? choice : 0;
  function load() {
    if (!apply || pending || !presets.length) return;
    if (widget.confirm && !window.confirm(`Load the preset “${presets[index]}”?`)) return;
    setPending(true);
    void apply(index)
      .catch(() => {})
      .finally(() => setPending(false));
  }
  return (
    <div className="sb-in-preset">
      <select
        className="sb-in-select"
        aria-label={`${widget.label || "Preset"} to load`}
        disabled={!presets.length}
        value={index}
        onChange={(e) => setChoice(Number(e.target.value))}
      >
        {!presets.length && <option value={0}>No presets</option>}
        {presets.map((name, i) => (
          <option key={i} value={i}>
            {name}
          </option>
        ))}
      </select>
      <button
        type="button"
        className="btn primary"
        disabled={!apply || pending || !presets.length}
        onClick={load}
      >
        {pending ? "Loading…" : "Load"}
      </button>
    </div>
  );
}
