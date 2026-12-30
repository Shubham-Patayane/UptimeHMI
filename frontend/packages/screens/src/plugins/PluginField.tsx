import type { CustomProp } from "@uptimehmi/model/screens.ts";
import { PropField } from "./PropField.tsx";
import { pluginFields } from "./customWidgets.ts";

type Props = {
  field: ReturnType<typeof pluginFields>[number];
  value: CustomProp;
  onChange: (next: CustomProp, typing?: boolean) => void;
};

/** One field the plugin describes: a list of choices, or a value. */
export function PluginField({ field, value, onChange }: Props) {
  if (field.hold !== "choice")
    return <PropField name={field.title} value={value} onChange={onChange} />;
  return (
    <label>
      {field.title}
      <select value={String(value)} onChange={(e) => onChange(e.target.value)}>
        {(field.choices ?? []).map((choice) => (
          <option key={choice} value={choice}>
            {choice}
          </option>
        ))}
      </select>
    </label>
  );
}
