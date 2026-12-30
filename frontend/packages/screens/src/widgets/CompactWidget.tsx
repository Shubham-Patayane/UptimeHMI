import { LockKeyhole, TriangleAlert } from "lucide-react";
import type { Source } from "@uptimehmi/model/opc.ts";
import { acceptsTag, defaultStyle, type Widget } from "@uptimehmi/model/screens.ts";
import type { Tag, Value } from "@uptimehmi/model/tags.ts";
import { originLabel, PlcMark } from "../TagOptions.tsx";
import {
  Alarm,
  Lamp,
  Pill,
  Reading,
  Setpoint,
  Slider,
  Status,
  Tile,
  Toggle,
  Track,
  type Body,
  type Write,
} from "./compactFaces.tsx";
import { stateWords, variantOf } from "../layout/variants.ts";

const controlKinds: readonly string[] = ["toggle", "setpoint", "slider"];

function face({
  kind,
  body,
  tag,
  value,
  mapId,
  computed,
}: {
  kind: string;
  body: Body;
  tag: Tag;
  value: Value | undefined;
  mapId: string;
  computed: string | null;
}) {
  if (kind === "toggle") return <Toggle {...body} />;
  if (kind === "indicator" || kind === "led") return <Lamp {...body} kind={kind} />;
  if (kind === "alarm") return <Alarm {...body} />;
  if (kind === "progress" || kind === "bar")
    return <Track {...body} unit={kind === "progress" ? "percent" : "value"} />;
  if (kind === "slider") return <Slider {...body} />;
  if (kind === "setpoint") return <Setpoint {...body} />;
  return <Reading tag={tag} value={value} mapId={mapId} computed={computed} />;
}

// One slim row (compact) or the control alone (bare) for the kinds in `variantKinds`, except buttons, which keep
// their own element and only restyle. Origin, PLC writes and read-only states stay visible as small marks.
export function CompactWidget({
  widget,
  tag,
  source,
  value,
  write,
  computed,
}: {
  widget: Widget;
  tag?: Tag;
  source: Source;
  value: Value | undefined;
  write?: Write;
  computed: string | null;
}) {
  const style = widget.style ?? defaultStyle;
  const variant = variantOf(widget);
  const bare = variant !== "compact";
  const label = widget.label || "Untitled";
  const { kind } = widget;
  const showLabel = !bare && !style.hideHeader;
  const head = (title: string) =>
    showLabel && (
      <span className="sb-cw-label" title={title}>
        {kind === "alarm" && <TriangleAlert size={13} aria-hidden="true" />}
        {label}
      </span>
    );
  if (!tag || !acceptsTag(kind, tag))
    return (
      <div className="sb-cw" data-variant={bare ? "bare" : "compact"} data-kind={kind}>
        {head(label)}
        <span className="sb-cw-note danger" title="Choose another tag">
          Binding unavailable
        </span>
      </div>
    );
  const control = controlKinds.includes(kind);
  const origin = originLabel(tag, source);
  // The designer passes no `write`, so only a read-only tag earns the lock; otherwise every control would show it there.
  const locked = control && !tag.writable;
  const body: Body = {
    label,
    tag,
    value,
    write,
    showState: style.showState,
    words: stateWords(style),
  };
  if (variant === "tile")
    return <Tile widget={widget} tag={tag} value={value} computed={computed} />;
  if (variant === "pill") return <Pill {...body} />;
  if (variant === "status")
    return (
      <Status widget={widget} tag={tag} value={value} computed={computed} words={body.words} />
    );
  return (
    <div
      className="sb-cw"
      data-variant={bare ? "bare" : "compact"}
      data-kind={kind}
      data-on={kind === "alarm" && value === true ? true : undefined}
      title={bare && !locked ? `${label} · ${origin}` : undefined}
    >
      {head(`${label} · ${origin}`)}
      {control && <PlcMark tag={tag} />}
      {locked && <LockKeyhole size={12} className="sb-cw-lock" aria-label="Read only" />}
      <span className="sb-cw-main">
        {face({ kind, body, tag, value, mapId: style.valueMap, computed })}
      </span>
    </div>
  );
}
