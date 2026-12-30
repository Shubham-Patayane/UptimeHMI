import {
  defaultSize,
  defaultStyle,
  type Kind,
  type Variant,
  type Widget,
} from "@uptimehmi/model/screens.ts";
import { fit, fitAround, within, type Size } from "./boxes.ts";
import { compactByDefault } from "./variants.ts";

/** Looks with a header above their value or control. */
const tall: readonly Variant[] = ["card", "status"];
/** These draw the same slim row in every look. */
const alwaysSlim: readonly Kind[] = ["button", "progress"];

/** The height at which nothing in a card of this kind is cut off. */
function cardHeight(kind: Kind): number {
  if (!compactByDefault.includes(kind)) return defaultSize[kind][1];
  // A setpoint shows its value above the field.
  return kind === "setpoint" ? 100 : 80;
}

/** The widget in another look. One that starts as a slim row grows into a card, and shrinks back again. */
export function withVariant(widget: Widget, variant: Variant, page: Size): Widget {
  const next = { ...widget, style: { ...(widget.style ?? defaultStyle), variant } } as Widget;
  const { kind, h } = widget;
  if (alwaysSlim.includes(kind)) return next;
  const needed = cardHeight(kind);
  const slim = defaultSize[kind][1];
  const height = tall.includes(variant) ? Math.max(h, needed) : h === needed ? slim : h;
  if (height === h) return next;
  const { x, y, w } = widget;
  const keep = within(page, widget) ? fit : fitAround;
  return { ...next, ...keep(page, { x, y, w, h: height }) };
}
