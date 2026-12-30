import { useState } from "react";
import { Minus, Plus } from "lucide-react";
import { formatValue } from "../../layout/format.ts";
import { TagKeypad } from "../TagKeypad.tsx";
import type { Bound } from "./inputKinds.ts";

/** A value with buttons to lower and raise it, and a keypad. */
export function StepperInput({ label, tag, value, enabled, send, step }: Bound & { step: number }) {
  const [keypad, setKeypad] = useState(false);
  if (value === undefined) return <span className="sb-cw-note">No signal</span>;
  // toPrecision drops float noise such as 0.1 + 0.2 before the value is clamped and written.
  const to = (dir: number) =>
    send(Math.min(tag.max, Math.max(tag.min, Number((value + dir * step).toPrecision(12)))));
  return (
    <div className="sb-in-stepper">
      <button
        type="button"
        aria-label={`Decrease ${label} by ${step}`}
        disabled={!enabled || value <= tag.min}
        onClick={() => void to(-1)}
      >
        <Minus size={13} aria-hidden="true" />
      </button>
      <button
        type="button"
        className="sb-in-value"
        aria-label={`Open keypad for ${label}`}
        title="Touch keypad"
        disabled={!enabled}
        onClick={() => setKeypad(true)}
      >
        {formatValue(tag, value)}
        <small>{tag.unit}</small>
      </button>
      <button
        type="button"
        aria-label={`Increase ${label} by ${step}`}
        disabled={!enabled || value >= tag.max}
        onClick={() => void to(1)}
      >
        <Plus size={13} aria-hidden="true" />
      </button>
      <TagKeypad
        open={keypad}
        setOpen={setKeypad}
        label={label}
        tag={tag}
        value={value}
        send={send}
      />
    </div>
  );
}
