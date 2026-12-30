import { useState } from "react";
import type { Tag, Values, Value } from "@uptimehmi/model/tags.ts";
import "./control.css";

export type Write = (id: string, value: Value) => Promise<void>;

/** `lock` is shown as the tooltip of a disabled control to say why it cannot write. */
export function Control({
  tag,
  values,
  write,
  lock,
}: {
  tag: Tag;
  values: Values;
  write?: Write;
  lock?: string;
}) {
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const { id } = tag;
  const current = values[id];
  async function apply(value: Value) {
    if (!write || busy) return;
    setBusy(true);
    try {
      await write(id, value);
      setInput("");
    } catch {
      /* The shell shows the server response. */
    } finally {
      setBusy(false);
    }
  }
  if (current === undefined) return null;
  return typeof current === "boolean" ? (
    <button
      type="button"
      role="switch"
      aria-checked={current}
      aria-label={tag.label}
      className="switch"
      disabled={!write || busy}
      title={lock || undefined}
      onClick={() => apply(!current)}
    >
      <span className="control-word">
        {id === "drain" ? (current ? "Open" : "Closed") : current ? "On" : "Off"}
      </span>
      <i />
    </button>
  ) : (
    <form
      className="number"
      title={lock || undefined}
      onSubmit={(e) => {
        e.preventDefault();
        void apply(Number(input));
      }}
    >
      <input
        type="number"
        step="any"
        min={tag.min}
        max={tag.max}
        required
        aria-label={`New ${tag.label}`}
        disabled={!write || busy}
        value={input}
        placeholder={String(current)}
        onChange={(e) => setInput(e.target.value)}
      />
      {tag.unit && <span className="control-word">{tag.unit}</span>}
      <button className="btn" disabled={!write || busy || !input}>
        Set
      </button>
    </form>
  );
}
