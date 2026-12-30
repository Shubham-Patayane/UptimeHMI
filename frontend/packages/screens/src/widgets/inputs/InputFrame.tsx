import type { ReactNode } from "react";
import type { Source } from "@uptimehmi/model/opc.ts";
import { defaultStyle } from "@uptimehmi/model/screens.ts";
import type { Tag } from "@uptimehmi/model/tags.ts";
import { LockKeyhole } from "lucide-react";
import { originLabel, PlcMark } from "../../TagOptions.tsx";
import { variantOf } from "../../layout/variants.ts";
import type { InputWidget } from "./inputKinds.ts";
import { widgetIcon } from "../registry.ts";

// Card, compact row or bare control around one input, with the origin, PLC and read-only marks the other controls show.
export function InputFrame({
  widget,
  tag,
  source,
  locked,
  children,
}: {
  widget: InputWidget;
  tag?: Tag;
  source: Source;
  locked: boolean;
  children: ReactNode;
}) {
  const variant = variantOf(widget);
  const label = widget.label || "Untitled";
  const origin = tag ? `${label} · ${originLabel(tag, source)}` : label;
  const lock = locked && (
    <LockKeyhole
      size={variant === "card" ? 14 : 12}
      className="sb-cw-lock"
      aria-label="Read only"
    />
  );
  if (variant === "card") {
    const Icon = widgetIcon(widget);
    return (
      <>
        <div className="sb-card-head" title={origin}>
          <Icon size={17} />
          <span>{label}</span>
          {tag && <small className="sb-origin">{originLabel(tag, source)}</small>}
          {tag && <PlcMark tag={tag} />}
          {lock}
        </div>
        <div className="sb-face sb-in-face">{children}</div>
      </>
    );
  }
  const bare = variant !== "compact";
  return (
    <div
      className="sb-cw"
      data-variant={bare ? "bare" : "compact"}
      data-kind={widget.kind}
      title={bare ? origin : undefined}
    >
      {!bare && !(widget.style ?? defaultStyle).hideHeader && (
        <span className="sb-cw-label" title={origin}>
          {label}
        </span>
      )}
      {tag && <PlcMark tag={tag} />}
      {lock}
      <span className="sb-cw-main">{children}</span>
    </div>
  );
}
