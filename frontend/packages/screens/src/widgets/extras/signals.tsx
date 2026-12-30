import { useState, type CSSProperties, type InputHTMLAttributes } from "react";
import { LockKeyhole } from "lucide-react";
import type { Tag, Value } from "@uptimehmi/model/tags.ts";
import { PlcMark } from "../../TagOptions.tsx";
import { formatValue } from "../../layout/format.ts";
import type { SignalWidget } from "../extraWidgets.tsx";

type Write = (id: string, value: Value) => Promise<void>;

export const percentOf = (tag: Tag, value: number) =>
  tag.max > tag.min
    ? Math.min(100, Math.max(0, ((value - tag.min) / (tag.max - tag.min)) * 100))
    : 0;

function PilotLight({ label, value }: { label: string; value: Value | undefined }) {
  const state = value === true ? "On" : value === false ? "Off" : "No signal";
  return (
    <div className="sb-led" data-on={value === true} data-signal={typeof value === "boolean"}>
      <span className="sb-led-lamp" role="img" aria-label={`${label}: ${state}`} />
      <span className="sb-led-label">{label}</span>
    </div>
  );
}

// The thumb follows the operator while dragging; one write goes out on release, not one per pixel.
export function useSlider(label: string, tag: Tag, value: Value | undefined, write?: Write) {
  const [draft, setDraft] = useState<number | null>(null);
  const [sending, setSending] = useState<number | null>(null);
  const live = typeof value === "number" && Number.isFinite(value);
  const shown = draft ?? sending ?? (live ? value : null);
  const enabled = !!write && tag.writable && live;
  function commit() {
    if (draft === null || !write) return;
    const next = draft;
    setDraft(null);
    setSending(next);
    void write(tag.id, next)
      .catch(() => {})
      .finally(() => setSending(null));
  }
  const input: InputHTMLAttributes<HTMLInputElement> = {
    type: "range",
    "aria-label": `${label} (${tag.unit || "value"})`,
    min: tag.min,
    max: tag.max,
    step: (tag.max - tag.min) / 100 || "any",
    value: shown ?? tag.min,
    disabled: !enabled,
    onChange: (e) => setDraft(Number(Number(e.target.value).toPrecision(6))),
    onPointerUp: commit,
    onKeyUp: commit,
    onBlur: commit,
  };
  return { shown, enabled, input };
}

function AnalogSlider({
  label,
  tag,
  value,
  write,
}: {
  label: string;
  tag: Tag;
  value: Value | undefined;
  write?: Write;
}) {
  const { shown, enabled, input } = useSlider(label, tag, value, write);
  return (
    <div className="sb-slider">
      <div className="sb-signal-head">
        <span>{label}</span>
        <PlcMark tag={tag} />
        {!enabled && <LockKeyhole size={13} aria-label="Read only" />}
        <output className="sb-signal-value">
          {shown === null ? "—" : formatValue(tag, shown)}
          <small>{tag.unit}</small>
        </output>
      </div>
      <input {...input} />
      <div className="sb-scale">
        <span>{tag.min}</span>
        <span>{tag.max}</span>
      </div>
    </div>
  );
}

function ProgressBar({ label, tag, value }: { label: string; tag: Tag; value: Value | undefined }) {
  const live = typeof value === "number" && Number.isFinite(value);
  const percent = live ? percentOf(tag, value) : 0;
  return (
    <div className="sb-progress">
      <div className="sb-signal-head">
        <span>{label}</span>
        <output className="sb-signal-value">
          {live ? `${Math.round(percent)}%` : "—"}
          {live && (
            <small>
              {formatValue(tag, value)} {tag.unit}
            </small>
          )}
        </output>
      </div>
      <div
        className="sb-progress-track"
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={live ? Math.round(percent) : undefined}
      >
        <span className="sb-progress-fill" style={{ "--fill": `${percent}%` } as CSSProperties} />
      </div>
    </div>
  );
}

export function SignalWidgetView({
  widget,
  tag,
  value,
  write,
}: {
  widget: SignalWidget;
  tag: Tag;
  value: Value | undefined;
  write?: Write;
}) {
  const label = widget.label || "Untitled";
  if (widget.kind === "led") return <PilotLight label={label} value={value} />;
  if (widget.kind === "slider")
    return <AnalogSlider label={label} tag={tag} value={value} write={write} />;
  return <ProgressBar label={label} tag={tag} value={value} />;
}
