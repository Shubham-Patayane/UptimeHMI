import type { ChoiceOption } from "@uptimehmi/model/screens.ts";
import { formatValue } from "../../layout/format.ts";
import type { Bound } from "./inputKinds.ts";

/** One of a few values, as a list or as buttons side by side. */
export function ChoiceInput({
  label,
  tag,
  value,
  enabled,
  send,
  options,
  kind,
}: Bound & { options: ChoiceOption[]; kind: "dropdown" | "segmented" }) {
  const match = options.find((o) => o.value === value);
  if (kind === "segmented")
    return (
      <div className="sb-in-seg" role="radiogroup" aria-label={label}>
        {options.map((o) => (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={o === match}
            disabled={!enabled}
            onClick={() => {
              if (o !== match) void send(o.value);
            }}
          >
            {o.label}
          </button>
        ))}
      </div>
    );
  return (
    <select
      className="sb-in-select"
      aria-label={label}
      disabled={!enabled}
      value={match ? String(match.value) : ""}
      onChange={(e) => void send(Number(e.target.value))}
    >
      {!match && (
        <option value="" disabled>
          {value === undefined ? "No signal" : `${formatValue(tag, value)} ${tag.unit}`}
        </option>
      )}
      {options.map((o) => (
        <option key={o.value} value={String(o.value)}>
          {o.label}
        </option>
      ))}
    </select>
  );
}
