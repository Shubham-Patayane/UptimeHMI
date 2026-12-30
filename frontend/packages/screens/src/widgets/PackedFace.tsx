import type { Widget } from "@uptimehmi/model/screens.ts";
import { cardOf, packedFace, type PackedFace as Face } from "@uptimehmi/model/widgetCards.ts";
import type { Tag, Value } from "@uptimehmi/model/tags.ts";
import { widgetIcon } from "./registry.ts";

function propsOf(widget: Widget): Record<string, unknown> {
  return "props" in widget && widget.props && typeof widget.props === "object"
    ? (widget.props as Record<string, unknown>)
    : {};
}

function captionOf(widget: Widget, props: Record<string, unknown>): string {
  const card = cardOf(widget.kind);
  const textField = card?.fields.find((field) => field.hold === "text");
  if (textField && typeof props[textField.key] === "string" && props[textField.key])
    return String(props[textField.key]);
  return widget.label || card?.title || widget.kind;
}

function toneOf(props: Record<string, unknown>): string | undefined {
  return typeof props.tone === "string" ? props.tone : undefined;
}

function shareOf(value: Value | undefined, tag?: Tag): number {
  if (typeof value === "boolean") return value ? 1 : 0;
  if (typeof value !== "number" || !Number.isFinite(value) || !tag || tag.max === tag.min) return 0;
  return Math.min(1, Math.max(0, (value - tag.min) / (tag.max - tag.min)));
}

function onOf(value: Value | undefined): boolean {
  return value === true || (typeof value === "number" && value !== 0);
}

function ChipFace({ caption, tone }: { caption: string; tone?: string }) {
  return (
    <div className="sb-face sb-pack sb-pack-chip" data-tone={tone}>
      <strong>{caption}</strong>
    </div>
  );
}

function ReadoutFace({ caption, value, unit }: { caption: string; value?: Value; unit?: string }) {
  const shown =
    value === undefined ? "—" : typeof value === "boolean" ? (value ? "On" : "Off") : String(value);
  return (
    <div className="sb-face sb-pack sb-pack-readout">
      <small>{caption}</small>
      <strong>{shown}</strong>
      {unit && <span>{unit}</span>}
    </div>
  );
}

function LampFace({ caption, on, tone }: { caption: string; on: boolean; tone?: string }) {
  return (
    <div className="sb-face sb-pack sb-pack-lamp" data-on={on} data-tone={tone}>
      <i aria-hidden="true" />
      <span>{caption}</span>
    </div>
  );
}

function BarFace({ caption, share, value }: { caption: string; share: number; value?: Value }) {
  return (
    <div className="sb-face sb-pack sb-pack-bar">
      <div className="sb-pack-bar-head">
        <span>{caption}</span>
        <strong>{value === undefined ? "—" : String(value)}</strong>
      </div>
      <div
        className="sb-pack-bar-track"
        role="meter"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(share * 100)}
      >
        <i style={{ width: `${Math.round(share * 100)}%` }} />
      </div>
    </div>
  );
}

function ButtonFace({
  caption,
  tag,
  write,
}: {
  caption: string;
  tag?: Tag;
  write?: (id: string, value: Value) => Promise<void>;
}) {
  const canWrite = !!write && !!tag?.writable;
  return (
    <div className="sb-face sb-pack sb-pack-button">
      <button
        type="button"
        disabled={!canWrite}
        onClick={() => {
          if (!canWrite || !tag) return;
          void write(tag.id, tag.type === "boolean" ? true : 1).catch(() => {});
        }}
      >
        {caption}
      </button>
    </div>
  );
}

/** Packed cards draw one of the named faces: chip, readout, lamp, bar or button. */
export function PackedFace({
  widget,
  value,
  tag,
  write,
}: {
  widget: Widget;
  value?: Value;
  tag?: Tag;
  write?: (id: string, value: Value) => Promise<void>;
}) {
  const card = cardOf(widget.kind);
  const Icon = widgetIcon(widget);
  const props = propsOf(widget);
  const caption = captionOf(widget, props);
  const tone = toneOf(props);
  const face: Face = packedFace(widget.kind) ?? "chip";
  return (
    <>
      <div className="sb-card-head" title={widget.label}>
        <Icon size={17} />
        <span>{widget.label || card?.title || widget.kind}</span>
      </div>
      {face === "readout" && <ReadoutFace caption={caption} value={value} unit={tag?.unit} />}
      {face === "lamp" && <LampFace caption={caption} on={onOf(value)} tone={tone} />}
      {face === "bar" && <BarFace caption={caption} share={shareOf(value, tag)} value={value} />}
      {face === "button" && <ButtonFace caption={caption} tag={tag} write={write} />}
      {face === "chip" && <ChipFace caption={caption} tone={tone} />}
    </>
  );
}
