import { buttonAccepts, pageActions, type Page, type Widget } from "@uptimehmi/model/screens.ts";
import type { Tag, Value } from "@uptimehmi/model/tags.ts";
import { LockKeyhole } from "lucide-react";
import { PlcMark } from "../TagOptions.tsx";
import { variantOf } from "../layout/variants.ts";
import { BindingProblem } from "./CardHead.tsx";
import { PageLink } from "./PageLink.tsx";
import type { Write } from "./instrumentScope.ts";
import { styleIconParts } from "./registry.ts";
import { SlimNotice } from "./symbols.tsx";

// Momentary buttons stay in symbols.tsx; these fire once per click.
export function ActionButton({
  widget,
  tag,
  value,
  pages,
  current,
  write,
  navigate,
  popup,
}: {
  widget: Extract<Widget, { kind: "button" }>;
  tag?: Tag;
  value: Value | undefined;
  pages: Page[];
  current: string;
  write?: Write;
  navigate?: (id: string) => void;
  popup?: (id: string) => void;
}) {
  const { action, label, style } = widget;
  const Picked = style?.icon ? styleIconParts[style.icon] : null;
  const variant = variantOf(widget);
  if ((pageActions as readonly string[]).includes(action)) {
    const target = pages.find((p) => p.id === widget.target);
    return (
      <PageLink
        label={label}
        target={target}
        dialog={action === "dialog"}
        active={action === "nav" && widget.target === current}
        open={action === "dialog" ? popup : navigate}
        variant={variant}
      />
    );
  }
  if ((!tag || !buttonAccepts(action, tag)) && variant !== "card")
    return <SlimNotice label={label} variant={variant} />;
  if (!tag || !buttonAccepts(action, tag)) return <BindingProblem widget={widget} />;
  const enabled = !!write && tag.writable && (action !== "toggle" || typeof value === "boolean");
  const next =
    action === "toggle"
      ? !value
      : tag.type === "boolean"
        ? widget.writeValue !== 0
        : widget.writeValue;
  return (
    <button
      type="button"
      className="sb-sym-button"
      data-on={value === true}
      data-variant={variant}
      data-filled={style?.filled || undefined}
      disabled={!enabled}
      onClick={() => void write?.(tag.id, next).catch(() => {})}
    >
      {!enabled && <LockKeyhole size={14} aria-label="Read only" />}
      {Picked && <Picked size={15} />}
      <span>{label}</span>
      <PlcMark tag={tag} />
    </button>
  );
}
