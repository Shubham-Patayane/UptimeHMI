import { useState, type CSSProperties } from "react";
import { Check, Grid3x3, TriangleAlert } from "lucide-react";
import type { Widget } from "@uptimehmi/model/screens.ts";
import type { Tag, Value } from "@uptimehmi/model/tags.ts";
import { percentOf, useSlider } from "./extraWidgets.tsx";
import { formatValue } from "../layout/format.ts";
import { TagKeypad } from "./TagKeypad.tsx";
import { widgetIcon } from "./registry.ts";
import { loadValueMaps, lookupValueMap } from "../layout/valueMaps.ts";

export type Write = (id: string, value: Value) => Promise<void>;
export type Body = {
  label: string;
  tag: Tag;
  value: Value | undefined;
  write?: Write;
  showState: boolean;
  words: [string, string];
};

const noSignal = <span className="sb-cw-note">No signal</span>;
export const isNumber = (value: Value | undefined): value is number =>
  typeof value === "number" && Number.isFinite(value);

export function Reading({
  tag,
  value,
  mapId,
  computed,
}: {
  tag: Tag;
  value: Value | undefined;
  mapId: string;
  computed: string | null;
}) {
  if (computed !== null) return <output className="sb-cw-value">{computed}</output>;
  if (!isNumber(value)) return noSignal;
  const entry = mapId ? lookupValueMap(loadValueMaps(), mapId, value) : undefined;
  return (
    <>
      <output className="sb-cw-value">
        {formatValue(tag, value)}
        <small>{tag.unit}</small>
      </output>
      {entry && (
        <span className="sb-map-pill" style={{ "--pill": entry.color } as CSSProperties}>
          {entry.text}
        </span>
      )}
    </>
  );
}

export function Toggle({ label, tag, value, write, showState, words }: Body) {
  const [pending, setPending] = useState(false);
  const live = typeof value === "boolean";
  function flip() {
    if (!write || pending || !live) return;
    setPending(true);
    void write(tag.id, !value)
      .catch(() => {})
      .finally(() => setPending(false));
  }
  return (
    <>
      {!live
        ? noSignal
        : showState && (
            <span className="sb-cw-state" data-on={value}>
              {words[value ? 0 : 1]}
            </span>
          )}
      <button
        type="button"
        role="switch"
        className="sb-cw-switch"
        aria-checked={value === true}
        aria-label={label}
        disabled={!write || !tag.writable || pending || !live}
        onClick={flip}
      />
    </>
  );
}

export function Lamp({
  label,
  value,
  showState,
  words,
  kind,
}: Body & { kind: "indicator" | "led" }) {
  const live = typeof value === "boolean";
  const state = live ? words[value ? 0 : 1] : "No signal";
  return (
    <>
      <i
        className={kind === "led" ? "sb-cw-lamp" : "sb-cw-dot"}
        data-on={value === true}
        data-signal={live}
        role="img"
        aria-label={`${label}: ${state}`}
      />
      {!live
        ? noSignal
        : showState && (
            <span className="sb-cw-state" data-on={value}>
              {state}
            </span>
          )}
    </>
  );
}

export function Alarm({ value, showState }: Body) {
  if (typeof value !== "boolean") return noSignal;
  return (
    <span role="status" className="sb-cw-badge" data-on={value}>
      <TriangleAlert size={12} aria-hidden="true" />
      {showState && (value ? "Alarm" : "Normal")}
    </span>
  );
}

// A stat tile: the accent-tinted icon, then a small caption over the big value.
export function Tile({
  widget,
  tag,
  value,
  computed,
}: {
  widget: Widget;
  tag: Tag;
  value: Value | undefined;
  computed: string | null;
}) {
  const Icon = widgetIcon(widget);
  const label = widget.label || "Untitled";
  return (
    <div className="sb-tile" title={label}>
      <span className="sb-tile-icon">
        <Icon />
      </span>
      <span className="sb-tile-text">
        {!widget.style?.hideHeader && <span className="sb-tile-label">{label}</span>}
        {computed !== null ? (
          <output className="sb-tile-value">{computed}</output>
        ) : isNumber(value) ? (
          <output className="sb-tile-value">
            {formatValue(tag, value)}
            <small>{tag.unit}</small>
          </output>
        ) : (
          noSignal
        )}
      </span>
    </div>
  );
}

// A status card: label and status dot, a state line, then a big value. An on/off tag's state is its on/off text; a
// number's is its value-map entry. The value is the expression when set, else the number or, for on/off, the state.
export function Status({
  widget,
  tag,
  value,
  computed,
  words,
}: {
  widget: Widget;
  tag: Tag;
  value: Value | undefined;
  computed: string | null;
  words: [string, string];
}) {
  const label = widget.label || "Untitled";
  const mapId = widget.style?.valueMap;
  const entry =
    isNumber(value) && mapId ? lookupValueMap(loadValueMaps(), mapId, value) : undefined;
  const live = typeof value === "boolean" || isNumber(value);
  const state = typeof value === "boolean" ? words[value ? 0 : 1] : entry?.text;
  const shown =
    computed ??
    (isNumber(value) ? (
      <>
        {formatValue(tag, value)}
        <small>{tag.unit}</small>
      </>
    ) : (
      state
    ));
  return (
    <div className="sb-status" title={label}>
      <span className="sb-status-head">
        {!widget.style?.hideHeader && <span className="sb-status-label">{label}</span>}
        <i
          className="sb-status-dot"
          data-on={typeof value === "boolean" ? value : live || undefined}
          data-signal={live}
          style={entry ? ({ "--dot": entry.color } as CSSProperties) : undefined}
        />
      </span>
      {!live
        ? noSignal
        : state && shown !== state && <span className="sb-status-state">{state}</span>}
      {live && <output className="sb-status-value">{shown}</output>}
    </div>
  );
}

export function Pill({ label, value, words }: Body) {
  if (typeof value !== "boolean") return <span className="sb-pill">{noSignal}</span>;
  const state = words[value ? 0 : 1];
  return (
    <span role="status" className="sb-pill" data-on={value} aria-label={`${label}: ${state}`}>
      {state}
    </span>
  );
}

export function Track({ label, tag, value, unit }: Body & { unit: "percent" | "value" }) {
  const live = isNumber(value);
  const percent = live ? percentOf(tag, value) : 0;
  return (
    <>
      <span
        className="sb-cw-track"
        role="progressbar"
        aria-label={label}
        aria-valuemin={tag.min}
        aria-valuemax={tag.max}
        aria-valuenow={live ? value : undefined}
        aria-valuetext={live ? `${formatValue(tag, value)} ${tag.unit}` : "No signal"}
      >
        <span className="sb-cw-fill" style={{ "--fill": `${percent}%` } as CSSProperties} />
      </span>
      {!live ? (
        noSignal
      ) : (
        <output className="sb-cw-value">
          {unit === "percent" ? (
            <>
              {Math.round(percent)}
              <small>%</small>
            </>
          ) : (
            <>
              {formatValue(tag, value)}
              <small>{tag.unit}</small>
            </>
          )}
        </output>
      )}
    </>
  );
}

export function Slider({ label, tag, value, write }: Body) {
  const { shown, input } = useSlider(label, tag, value, write);
  return (
    <>
      <input {...input} className="sb-cw-range" />
      {shown === null ? (
        noSignal
      ) : (
        <output className="sb-cw-value">
          {formatValue(tag, shown)}
          <small>{tag.unit}</small>
        </output>
      )}
    </>
  );
}

export function Setpoint({ label, tag, value, write }: Body) {
  const [entry, setEntry] = useState("");
  const [pending, setPending] = useState(false);
  const [keypad, setKeypad] = useState(false);
  const live = isNumber(value);
  const enabled = !!write && tag.writable && live && !pending;
  function apply(next: number) {
    if (!enabled || !write) return;
    setPending(true);
    void write(tag.id, next)
      .then(
        () => setEntry(""),
        () => {},
      )
      .finally(() => setPending(false));
  }
  return (
    <>
      <form
        className="sb-cw-form"
        onSubmit={(e) => {
          e.preventDefault();
          if (!entry) return;
          apply(Number(entry));
        }}
      >
        {live ? (
          <output className="sb-cw-value">
            {formatValue(tag, value)}
            <small>{tag.unit}</small>
          </output>
        ) : (
          noSignal
        )}
        <input
          className="sb-cw-input"
          type="number"
          step="any"
          required
          aria-label={`New ${label} (${tag.unit})`}
          min={tag.min}
          max={tag.max}
          placeholder="Set"
          title={`${tag.min} – ${tag.max} ${tag.unit}`}
          disabled={!enabled}
          value={entry}
          onChange={(e) => setEntry(e.target.value)}
        />
        <button
          type="button"
          className="sb-cw-apply"
          aria-label={`Open keypad for ${label}`}
          title="Touch keypad"
          disabled={!enabled}
          onClick={() => setKeypad(true)}
        >
          <Grid3x3 size={12} aria-hidden="true" />
        </button>
        <button
          type="submit"
          className="sb-cw-apply"
          aria-label={`Apply ${label}`}
          disabled={!enabled || !entry}
        >
          <Check size={13} aria-hidden="true" />
        </button>
      </form>
      <TagKeypad
        open={keypad}
        setOpen={setKeypad}
        label={label}
        tag={tag}
        value={live ? value : undefined}
        send={apply}
      />
    </>
  );
}
