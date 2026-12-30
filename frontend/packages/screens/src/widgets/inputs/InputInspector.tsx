import { limits, type ChoiceOption, type Widget } from "@uptimehmi/model/screens.ts";
import type { Tag } from "@uptimehmi/model/tags.ts";
import { X } from "lucide-react";

// Designer fields for the input kinds; renders nothing for every other kind.
export function InputInspector({
  widget,
  tag,
  onChange,
}: {
  widget: Widget;
  tag?: Tag;
  onChange: (next: Widget, typing?: boolean) => void;
}) {
  if (widget.kind === "stepper")
    return (
      <label>
        Step
        <input
          type="number"
          min={0}
          step="any"
          value={widget.step}
          onChange={(e) => {
            const step = Number(e.target.value);
            if (Number.isFinite(step) && step > 0) onChange({ ...widget, step }, true);
          }}
        />
      </label>
    );
  if (widget.kind !== "dropdown" && widget.kind !== "segmented") return null;
  const { options } = widget;
  const set = (next: ChoiceOption[], typing = false) =>
    onChange({ ...widget, options: next }, typing);
  const edit = (i: number, patch: Partial<ChoiceOption>, typing = false) =>
    set(
      options.map((o, j) => (j === i ? { ...o, ...patch } : o)),
      typing,
    );
  const add = () => {
    const value =
      tag?.type === "boolean"
        ? options.some((o) => o.value === 0)
          ? 1
          : 0
        : options.reduce((high, o) => Math.max(high, o.value + 1), tag?.min ?? 0);
    set([...options, { value, label: String(value) }]);
  };
  return (
    <>
      {options.map((option, i) => (
        <div key={i} className="sb-row">
          <input
            type="number"
            step="any"
            aria-label={`Option ${i + 1} value`}
            value={option.value}
            min={tag?.type === "boolean" ? 0 : undefined}
            max={tag?.type === "boolean" ? 1 : undefined}
            onChange={(e) => {
              const value = Number(e.target.value);
              if (e.target.value !== "" && Number.isFinite(value)) edit(i, { value }, true);
            }}
          />
          <input
            aria-label={`Option ${i + 1} label`}
            maxLength={limits.label}
            value={option.label}
            onChange={(e) => edit(i, { label: e.target.value }, true)}
          />
          <button
            type="button"
            className="sb-remove"
            aria-label={`Remove option ${i + 1}`}
            title="Remove option"
            onClick={() => set(options.filter((_, j) => j !== i))}
          >
            <X size={12} />
          </button>
        </div>
      ))}
      <button
        type="button"
        disabled={options.length >= (tag?.type === "boolean" ? 2 : limits.options)}
        onClick={add}
        title={options.length >= limits.options ? `Up to ${limits.options} options` : undefined}
      >
        + Add option
      </button>
    </>
  );
}
