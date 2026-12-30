import { useState } from "react";
import { Check } from "lucide-react";
import type { Bound } from "./inputKinds.ts";

// The browser's own number validation enforces the tag range before a write is sent.
export function TextInput({ label, tag, value, enabled, send }: Bound) {
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <form
      className="sb-in-text"
      onSubmit={(e) => {
        e.preventDefault();
        if (draft !== null && draft.trim() !== "")
          void send(Number(draft)).then(
            () => setDraft(null),
            () => {},
          );
      }}
    >
      <input
        type="number"
        step="any"
        required
        aria-label={`${label} (${tag.unit})`}
        min={tag.min}
        max={tag.max}
        title={`${tag.min} – ${tag.max} ${tag.unit}`}
        placeholder={value === undefined ? "No signal" : undefined}
        disabled={!enabled}
        value={draft ?? (value === undefined ? "" : String(value))}
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Escape") setDraft(null);
        }}
      />
      {tag.unit && <small>{tag.unit}</small>}
      <button
        type="submit"
        className="sb-cw-apply"
        aria-label={`Apply ${label}`}
        disabled={!enabled || draft === null}
      >
        <Check size={13} aria-hidden="true" />
      </button>
    </form>
  );
}
