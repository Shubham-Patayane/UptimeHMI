import { useEffect, useRef, useState } from "react";
import { LockKeyhole } from "lucide-react";
import type { Variant, WidgetStyle } from "@uptimehmi/model/screens.ts";
import type { Tag } from "@uptimehmi/model/tags.ts";
import { PlcMark } from "../../TagOptions.tsx";
import { styleIconParts } from "../registry.ts";

type Write = (id: string, value: boolean) => Promise<void>;

export function Momentary({
  tag,
  label,
  value,
  write,
  silent = false,
  variant,
  style,
}: {
  tag: Tag;
  label: string;
  value: boolean;
  write?: Write;
  /** The tag has no reading, so the button is drawn but does nothing. */
  silent?: boolean;
  variant: Variant;
  style?: WidgetStyle;
}) {
  const Picked = style?.icon ? styleIconParts[style.icon] : null;
  const [held, setHeld] = useState(false);
  const release = useRef<(() => void) | null>(null);
  const enabled = !!write && tag.writable;
  useEffect(() => () => release.current?.(), []);
  // A momentary command must never latch: every way of letting go writes false.
  function hold(next: boolean) {
    if (held === next || (next && !enabled)) return;
    setHeld(next);
    release.current = next ? () => void write?.(tag.id, false).catch(() => {}) : null;
    write?.(tag.id, next).catch(() => {});
  }
  return (
    <button
      type="button"
      className="sb-sym-button"
      data-on={value}
      data-variant={variant}
      aria-pressed={held}
      data-filled={style?.filled || undefined}
      disabled={!enabled}
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        hold(true);
      }}
      onPointerUp={() => hold(false)}
      onPointerCancel={() => hold(false)}
      onLostPointerCapture={() => hold(false)}
      onKeyDown={(e) => {
        if ((e.key === " " || e.key === "Enter") && !e.repeat) hold(true);
      }}
      onKeyUp={(e) => {
        if (e.key === " " || e.key === "Enter") hold(false);
      }}
      onBlur={() => hold(false)}
    >
      {!enabled && !silent && <LockKeyhole size={14} aria-label="Read only" />}
      {Picked && <Picked size={15} />}
      <span>{label}</span>
      {silent && <small className="sb-note">No signal</small>}
      <PlcMark tag={tag} />
    </button>
  );
}
