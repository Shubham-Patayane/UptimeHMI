import { limits, type CustomProp } from "@uptimehmi/model/screens.ts";
import { Plus, Trash2 } from "lucide-react";
import type { Custom } from "./plugins.ts";

type Props = {
  widget: Custom;
  /** Values the plugin does not describe itself. */
  extra: [string, CustomProp][];
  setProp: (key: string, value: CustomProp, typing?: boolean) => void;
  onChange: (next: Custom, typing?: boolean) => void;
};

/** Named values for a plugin that does not describe its own fields. */
export function FreeProps({ widget, extra, setProp, onChange }: Props) {
  const rename = (from: string, to: string) =>
    onChange(
      {
        ...widget,
        props: Object.fromEntries(
          Object.entries(widget.props).map(([k, v]) => [k === from ? to : k, v]),
        ),
      },
      true,
    );
  return (
    <>
      {extra.map(([key, value], i) => (
        <div key={i} className="sb-row">
          <input
            aria-label="Prop name"
            placeholder="name"
            value={key}
            onChange={(e) => rename(key, e.target.value)}
          />
          <input
            aria-label={`Value of ${key}`}
            placeholder="value"
            maxLength={limits.customText}
            value={String(value)}
            onChange={(e) => setProp(key, e.target.value, true)}
          />
          <button
            className="sb-remove"
            aria-label={`Remove ${key}`}
            onClick={() =>
              onChange({
                ...widget,
                props: Object.fromEntries(Object.entries(widget.props).filter(([k]) => k !== key)),
              })
            }
          >
            <Trash2 size={14} />
          </button>
        </div>
      ))}
      <button
        disabled={Object.keys(widget.props).length >= limits.customProps || "prop" in widget.props}
        onClick={() => setProp("prop", "")}
      >
        <Plus size={14} />
        Add prop
      </button>
    </>
  );
}
