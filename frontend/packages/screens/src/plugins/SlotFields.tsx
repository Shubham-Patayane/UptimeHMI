import type { WidgetBinds } from "@uptimehmi/model/binds.ts";
import type { Tag } from "@uptimehmi/model/tags.ts";
import { slotAccepts, type Slots } from "@uptimehmi/widget-sdk";

/** One tag picker per slot. `onChange` gets undefined when the widget has no bindings left. */
export function SlotFields({
  slots,
  binds,
  catalog,
  onChange,
}: {
  slots: Slots;
  binds?: WidgetBinds;
  catalog: readonly Tag[];
  onChange: (next: WidgetBinds | undefined) => void;
}) {
  return Object.entries(slots).map(([key, slot]) => {
    const bind = binds?.[key];
    const current = bind?.from === "tag" ? bind.tag : "";
    const choices = catalog.filter((tag) => slotAccepts(slot, tag));
    const pick = (tag: string) => {
      const { [key]: _old, ...rest } = binds ?? {};
      const next: WidgetBinds = tag ? { ...rest, [key]: { from: "tag", tag } } : rest;
      onChange(Object.keys(next).length ? next : undefined);
    };
    return (
      <label key={key}>
        {slot.title}
        <select value={current} onChange={(e) => pick(e.target.value)}>
          <option value="">None</option>
          {current && !choices.some((tag) => tag.id === current) && (
            <option value={current} disabled>
              Missing tag
            </option>
          )}
          {choices.map((tag) => (
            <option key={tag.id} value={tag.id}>
              {tag.label}
              {tag.unit && ` (${tag.unit})`}
            </option>
          ))}
        </select>
      </label>
    );
  });
}
