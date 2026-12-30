import { useState } from "react";
import type { Tag, Value } from "@uptimehmi/model/tags.ts";
import { LockKeyhole } from "lucide-react";
import { originLabel, PlcMark } from "../TagOptions.tsx";
import { CardHead } from "./CardHead.tsx";
import { SetpointForm } from "./SetpointForm.tsx";
import { StateFace } from "./StateFace.tsx";
import { MappedReading, PanelTrend, SilentFace, Sparkline } from "./instrumentFaces.tsx";
import { PidSymbol } from "./PidSymbol.tsx";
import { Meter } from "./Meter.tsx";
import type { InstrumentScope } from "./instrumentScope.ts";
import { getWidgetSpec } from "./registry.ts";

type Props = Pick<InstrumentScope, "widget" | "source" | "value" | "write" | "feed"> & {
  tag: Tag;
  /** The result of the widget's formula, null without one. */
  computed: string | null;
};

/** The card of a widget with one tag: a reading, a gauge, a switch, a setpoint or a trend. */
export function SignalCard({ widget, tag, source, value, write, feed, computed }: Props) {
  const { kind, label } = widget;
  const [entry, setEntry] = useState("");
  const [pending, setPending] = useState(false);
  const [keypad, setKeypad] = useState(false);
  const control = kind === "toggle" || kind === "setpoint";
  async function send(next: Value) {
    if (!tag.writable || !write || pending) return;
    setPending(true);
    try {
      await write(tag.id, next);
      setEntry("");
    } catch {
      // The shell reports rejected commands. Keep the input available for correction.
    } finally {
      setPending(false);
    }
  }

  const available =
    value !== undefined &&
    typeof value === tag.type &&
    (typeof value === "boolean" || Number.isFinite(value));
  return (
    <>
      <CardHead widget={widget} title={`${label} · ${originLabel(tag, source)}`}>
        <small className="sb-origin">{originLabel(tag, source)}</small>
        {control && <PlcMark tag={tag} />}
        {control && !write && <LockKeyhole size={14} aria-label="Read only" />}
      </CardHead>
      {widget.kind === "trend" ? (
        <PanelTrend tag={tag} value={value} minutes={widget.minutes} feed={feed} />
      ) : (
        <div className="sb-face">
          {computed !== null ? (
            <div className="sb-number">{computed}</div>
          ) : available && getWidgetSpec(kind)?.render ? (
            getWidgetSpec(kind)!.render!({ widget, tag, source, value, write, feed })
          ) : kind === "valve" || kind === "heater" || kind === "blower" || kind === "pump" ? (
            <PidSymbol kind={kind} tag={tag} value={available ? value : undefined} />
          ) : !available ? (
            <SilentFace kind={kind} tag={tag} label={label} />
          ) : kind === "reading" && typeof value === "number" && widget.style?.valueMap ? (
            <MappedReading tag={tag} value={value} mapId={widget.style.valueMap} />
          ) : typeof value === "boolean" ? (
            <StateFace
              widget={widget}
              value={value}
              toggle={kind === "toggle" ? () => void send(!value) : undefined}
              disabled={!write || pending}
            />
          ) : (
            <Meter kind={kind} tag={tag} value={value} />
          )}
          {kind === "reading" && widget.style?.sparkline && <Sparkline tag={tag} feed={feed} />}
          {kind === "setpoint" && available && (
            <SetpointForm
              label={label}
              tag={tag}
              value={value}
              entry={entry}
              setEntry={setEntry}
              keypad={keypad}
              setKeypad={setKeypad}
              pending={pending}
              writable={!!write}
              send={send}
            />
          )}
        </div>
      )}
    </>
  );
}
