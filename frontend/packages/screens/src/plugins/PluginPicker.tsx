import { RefreshCw } from "lucide-react";
import type { PluginManifest } from "./customWidgets.ts";

type Props = {
  plugin: string;
  plugins: PluginManifest[] | null;
  /** The widget was added as this plugin, so only its name is shown. */
  fixed: boolean;
  onChoose: (id: string) => void;
  onReload: () => void;
};

/** Which plugin a widget shows. */
export function PluginPicker({ plugin, plugins, fixed, onChoose, onReload }: Props) {
  const manifest = plugins?.find((p) => p.id === plugin);
  const reload = (
    <button aria-label="Reload plugin list" title="Reload plugin list" onClick={onReload}>
      <RefreshCw size={14} />
    </button>
  );
  if (fixed)
    return (
      <div className="sb-row">
        <strong>{manifest?.title ?? plugin}</strong>
        {!manifest?.native && reload}
      </div>
    );
  return (
    <label>
      Plugin
      <div className="sb-row">
        <select value={plugin} onChange={(e) => onChoose(e.target.value)}>
          <option value="">None</option>
          {plugin && !manifest && (
            <option value={plugin} disabled>
              {plugin} (not installed)
            </option>
          )}
          {plugins?.map((p) => (
            <option key={p.id} value={p.id}>
              {p.title}
            </option>
          ))}
        </select>
        {reload}
      </div>
    </label>
  );
}
