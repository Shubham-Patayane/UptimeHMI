import { defaultStyle, type Widget } from "@uptimehmi/model/screens.ts";
import { loadValueMaps } from "@uptimehmi/screens/layout/valueMaps.ts";
import type { UpdateWidget } from "./scope.ts";

/** Shows words in place of numbers, from a saved value map. */
export function ValueMapField({ widget, onChange }: { widget: Widget; onChange: UpdateWidget }) {
  const style = widget.style ?? defaultStyle;
  const valueMaps = loadValueMaps();
  return (
    <label>
      Value map
      <select
        value={style.valueMap}
        onChange={(e) => onChange({ ...widget, style: { ...style, valueMap: e.target.value } })}
      >
        <option value="">None</option>
        {!!style.valueMap && !valueMaps.some((m) => m.id === style.valueMap) && (
          <option value={style.valueMap} disabled>
            Missing map
          </option>
        )}
        {valueMaps.map((m) => (
          <option key={m.id} value={m.id}>
            {m.name}
          </option>
        ))}
      </select>
    </label>
  );
}
