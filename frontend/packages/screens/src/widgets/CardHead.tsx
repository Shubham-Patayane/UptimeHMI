import type { ReactNode } from "react";
import type { Widget } from "@uptimehmi/model/screens.ts";
import { widgetIcon } from "./registry.ts";

type Props = {
  widget: Widget;
  /** The tooltip, when it says more than the name. */
  title?: string;
  /** Marks at the right, such as the origin of the value. */
  children?: ReactNode;
};

/** The icon and the name at the top of a card. */
export function CardHead({ widget, title = widget.label, children }: Props) {
  const Icon = widgetIcon(widget);
  return (
    <div className="sb-card-head" title={title}>
      <Icon size={17} />
      <span>{widget.label || "Untitled"}</span>
      {children}
    </div>
  );
}

/** A card whose tag is missing or does not fit the widget. */
export function BindingProblem({ widget }: { widget: Widget }) {
  const Icon = widgetIcon(widget);
  return (
    <>
      <div className="sb-card-head" title={widget.label}>
        <Icon size={17} />
        <span>{widget.label}</span>
      </div>
      <div className="sb-face danger">Binding unavailable · choose another tag</div>
    </>
  );
}
