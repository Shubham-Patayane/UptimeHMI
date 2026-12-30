import { defaultStyle, limits, type Widget } from "@uptimehmi/model/screens.ts";
import type { UpdateWidget } from "./scope.ts";

/** Text calculated from tags. */
export function ExpressionField({ widget, onChange }: { widget: Widget; onChange: UpdateWidget }) {
  const style = widget.style ?? defaultStyle;
  return (
    <label>
      {widget.kind === "indicator" ? "Value expression" : "Expression"}
      <input
        value={style.expression}
        maxLength={limits.expression}
        placeholder='e.g. level > 80 ? "High" : "OK"'
        onChange={(e) =>
          onChange(
            {
              ...widget,
              style: { ...style, expression: e.target.value },
            },
            true,
          )
        }
      />
    </label>
  );
}
