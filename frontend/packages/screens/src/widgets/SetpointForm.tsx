import type { Tag, Value } from "@uptimehmi/model/tags.ts";
import { Grid3x3 } from "lucide-react";
import { TagKeypad } from "./TagKeypad.tsx";

type Props = {
  label: string;
  tag: Tag;
  value: Value;
  /** Kept by the card, so what was typed survives a short loss of signal. */
  entry: string;
  setEntry: (entry: string) => void;
  keypad: boolean;
  setKeypad: (open: boolean) => void;
  pending: boolean;
  /** False when this user may not write. */
  writable: boolean;
  send: (next: Value) => Promise<void>;
};

/** Types a new setpoint, by keyboard or touch keypad. */
export function SetpointForm({
  label,
  tag,
  value,
  entry,
  setEntry,
  keypad,
  setKeypad,
  pending,
  writable,
  send,
}: Props) {
  return (
    <>
      <form
        className="sb-command"
        onSubmit={(e) => {
          e.preventDefault();
          if (entry) void send(Number(entry));
        }}
      >
        <input
          aria-label={`New ${label} (${tag.unit})`}
          type="number"
          step="any"
          required
          disabled={!writable || pending}
          min={tag.min}
          max={tag.max}
          placeholder={`${tag.min} – ${tag.max}`}
          value={entry}
          onChange={(e) => setEntry(e.target.value)}
        />
        <button
          type="button"
          className="btn"
          aria-label={`Open keypad for ${label}`}
          title="Touch keypad"
          disabled={!writable || pending}
          onClick={() => setKeypad(true)}
        >
          <Grid3x3 size={14} aria-hidden="true" />
        </button>
        <button className="btn primary" disabled={!writable || !entry || pending}>
          {pending ? "Sending…" : "Apply"}
        </button>
      </form>
      <TagKeypad
        open={keypad}
        setOpen={setKeypad}
        label={label}
        tag={tag}
        value={typeof value === "number" ? value : undefined}
        send={send}
      />
    </>
  );
}
