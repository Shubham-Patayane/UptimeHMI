import type { Layer } from "@uptimehmi/model/screens.ts";

/** The layers of a surface as list options, the top one first. */
export function LayerOptions({ layers }: { layers: readonly Layer[] }) {
  return [...layers].reverse().map((layer) => (
    <option key={layer.id} value={layer.id}>
      {layer.name}
    </option>
  ));
}
