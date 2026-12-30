import type { Page, Widget } from "@uptimehmi/model/screens.ts";
import { fitAround, type Box } from "@uptimehmi/screens/layout/boxes.ts";
import { reshape } from "@uptimehmi/screens/layout/design.ts";
import type { UpdateWidget } from "./scope.ts";

const fields: [keyof Box, string][] = [
  ["x", "X"],
  ["y", "Y"],
  ["w", "Width"],
  ["h", "Height"],
];

type Props = { widget: Widget; surface: Page; onChange: UpdateWidget };

/** Position and size of one widget, kept on the page or in the room around it. */
export function BoxFields({ widget, surface, onChange }: Props) {
  return (
    <div className="sb-box">
      {fields.map(([key, label]) => (
        <label key={key}>
          {label}
          <input
            type="number"
            step={1}
            value={widget[key]}
            onChange={(e) => {
              const value = Number(e.target.value);
              if (e.target.value === "" || !Number.isFinite(value)) return;
              onChange(reshape(widget, fitAround(surface, { ...widget, [key]: value })), true);
            }}
          />
        </label>
      ))}
    </div>
  );
}
