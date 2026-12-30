import type { Widget } from "@uptimehmi/model/screens.ts";
import { stateWords } from "../layout/variants.ts";

type Props = {
  widget: Widget;
  value: boolean;
  /** Turns the tag on or off; left out for a widget that only shows it. */
  toggle?: () => void;
  disabled: boolean;
};

/** On or off, with a switch for a control. */
export function StateFace({ widget, value, toggle, disabled }: Props) {
  return (
    <div className="sb-state" data-on={value}>
      <span>
        <i />
        {stateWords(widget.style)[value ? 0 : 1]}
      </span>
      {toggle && (
        <button
          type="button"
          role="switch"
          aria-checked={value}
          aria-label={widget.label}
          disabled={disabled}
          onClick={toggle}
        />
      )}
    </div>
  );
}
