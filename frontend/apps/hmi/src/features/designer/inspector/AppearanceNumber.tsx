import {
  maxStyleDecimals,
  taglessKinds,
  valueAligns,
  valueFormats,
  type ValueAlign,
  type Variant,
  type Widget,
  type WidgetStyle,
} from "@uptimehmi/model/screens.ts";
import { AlignCenter, AlignLeft, AlignRight } from "lucide-react";
import { AppearanceRow, Segments } from "./AppearanceRow.tsx";
import { formatText } from "./appearanceText.ts";

const alignIcons: Record<ValueAlign, [typeof AlignLeft, string]> = {
  start: [AlignLeft, "Start"],
  center: [AlignCenter, "Centre"],
  end: [AlignRight, "End"],
};

type Props = {
  widget: Widget;
  style: WidgetStyle;
  variant: Variant;
  set: (patch: Partial<WidgetStyle>, typing?: boolean) => void;
};

/** How a value is written: alignment, format and decimals. */
export function AppearanceNumber({ widget, style, variant, set }: Props) {
  const valued = !taglessKinds.includes(widget.kind);
  return (
    <>
      {valued && (
        <AppearanceRow name="Align">
          <Segments label="Value alignment">
            {valueAligns.map((a) => {
              const [Icon, text] = alignIcons[a];
              return (
                <button
                  key={a}
                  type="button"
                  aria-pressed={(style.align ?? "center") === a}
                  aria-label={text}
                  title={text}
                  disabled={variant !== "card"}
                  onClick={() => set({ align: a })}
                >
                  <Icon size={13} />
                </button>
              );
            })}
          </Segments>
        </AppearanceRow>
      )}
      <AppearanceRow name="Format">
        <select
          aria-label="Value format"
          title="Duration reads the value as seconds"
          value={style.format ?? "number"}
          onChange={(e) => set({ format: valueFormats.find((f) => f === e.target.value) })}
        >
          {valueFormats.map((f) => (
            <option key={f} value={f}>
              {formatText[f]}
            </option>
          ))}
        </select>
      </AppearanceRow>
      <AppearanceRow name="Decimals">
        <select
          aria-label="Decimals"
          value={style.decimals ?? "auto"}
          onChange={(e) =>
            set({ decimals: e.target.value === "auto" ? undefined : Number(e.target.value) })
          }
        >
          <option value="auto">Automatic</option>
          {Array.from({ length: maxStyleDecimals + 1 }, (_, n) => (
            <option key={n} value={n}>
              {n}
            </option>
          ))}
        </select>
      </AppearanceRow>
    </>
  );
}
