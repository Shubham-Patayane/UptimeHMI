import type { Preset } from "@uptimehmi/model/protocol.ts";
import type { Tag, Value } from "@uptimehmi/model/tags.ts";

/** One setting that at least one preset has, and how to show it. */
type PresetColumn = { id: string; label: string; show: (preset: Preset) => string };

function text(value: Value | undefined, unit: string) {
  if (value === undefined) return "";
  return typeof value === "boolean" ? (value ? "On" : "Off") : `${value} ${unit}`.trim();
}

/** The settings of all presets together: the simulator's first, then tags in project order. */
export function presetColumns(presets: Preset[], tags: Tag[]): PresetColumn[] {
  const used = new Set(presets.flatMap((preset) => Object.keys(preset.values ?? {})));
  const known = tags.filter((tag) => used.has(tag.id));
  const lost = [...used].filter((id) => !tags.some((tag) => tag.id === id));
  const percent = (value: number | undefined) => (value === undefined ? "" : `${value}%`);
  const simulator: PresetColumn[] = [
    { id: "target", label: "Target", show: (preset) => percent(preset.target) },
    { id: "speed", label: "Pump", show: (preset) => percent(preset.speed) },
  ];
  return [
    ...(presets.some((preset) => preset.target !== undefined) ? simulator : []),
    ...known.map(({ id, label, unit }) => ({
      id,
      label,
      show: (preset: Preset) => text(preset.values?.[id], unit),
    })),
    ...lost.map((id) => ({
      id,
      label: `${id} (unmapped)`,
      show: (preset: Preset) => text(preset.values?.[id], ""),
    })),
  ];
}
