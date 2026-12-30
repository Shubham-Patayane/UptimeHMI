import { takesClick } from "@uptimehmi/model/behavior.ts";
import type { Page, Widget } from "@uptimehmi/model/screens.ts";
import { useScreenText } from "../layout/translations.ts";

type Openers = {
  navigate?: (id: string) => void;
  popup?: (id: string) => void;
  trend?: (tag: string) => void;
};

/** The button beneath a widget that opens what its click says. Controls on top of it keep their own clicks. */
export function ClickArea({
  widget,
  pages,
  open,
}: {
  widget: Widget;
  pages: readonly Page[];
  open: Openers;
}) {
  const tr = useScreenText();
  const click = widget.behavior?.click;
  if (!click || !takesClick(widget.kind)) return null;
  const { action, target } = click;
  const page = pages.find((item) => item.id === target);
  const opener = action === "trend" ? open.trend : action === "dialog" ? open.popup : open.navigate;
  const goal = action === "trend" ? widget.tag : page?.id;
  if (!opener || !goal) return null;
  const name = page ? `Open ${tr(page.name)}` : `Trend of ${tr(widget.label)}`;
  return (
    <button
      type="button"
      className="sb-click"
      aria-label={name}
      title={name}
      onClick={() => opener(goal)}
    />
  );
}
