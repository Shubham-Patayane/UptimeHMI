import {
  styleSizes,
  variants,
  type Variant,
  type Widget,
  type WidgetStyle,
} from "@uptimehmi/model/screens.ts";
import { variantKinds, variantsFor } from "@uptimehmi/screens/layout/variants.ts";
import { AppearanceRow, Segments } from "./AppearanceRow.tsx";
import { variantText, sizeText } from "./appearanceText.ts";

type Props = {
  widget: Widget;
  style: WidgetStyle;
  variant: Variant;
  setVariant: (variant: Variant) => void;
  set: (patch: Partial<WidgetStyle>, typing?: boolean) => void;
};

/** The style of the widget, its size and where its label goes. */
export function AppearanceShape({ widget, style, variant, setVariant, set }: Props) {
  const labelAt = style.hideHeader ? "hidden" : (style.labelPosition ?? "top");
  return (
    <>
      {variantKinds.includes(widget.kind) && (
        <AppearanceRow name="Style">
          <Segments label="Widget style">
            {variantsFor(widget.kind, variants).map((v) => (
              <button
                key={v}
                type="button"
                aria-pressed={variant === v}
                title={variantText[v][1]}
                onClick={() => setVariant(v)}
              >
                <i className="sb-appear-glyph" data-variant={v} aria-hidden="true">
                  <b />
                  <b />
                </i>
                {variantText[v][0]}
              </button>
            ))}
          </Segments>
        </AppearanceRow>
      )}
      <AppearanceRow name="Size">
        <Segments label="Text and control size">
          {styleSizes.map((s) => (
            <button
              key={s}
              type="button"
              aria-pressed={style.size === s}
              aria-label={{ sm: "Small", md: "Medium", lg: "Large" }[s]}
              onClick={() => set({ size: s })}
            >
              {sizeText[s]}
            </button>
          ))}
        </Segments>
      </AppearanceRow>
      <AppearanceRow name="Label">
        <Segments label="Label position">
          <button
            type="button"
            aria-pressed={labelAt === "top"}
            disabled={variant === "bare"}
            onClick={() => set({ hideHeader: false, labelPosition: "top" })}
          >
            Top
          </button>
          <button
            type="button"
            aria-pressed={labelAt === "bottom"}
            disabled={variant !== "card"}
            title={variant === "card" ? undefined : "Cards only"}
            onClick={() => set({ hideHeader: false, labelPosition: "bottom" })}
          >
            Bottom
          </button>
          <button
            type="button"
            aria-pressed={labelAt === "hidden"}
            disabled={variant === "bare"}
            onClick={() => set({ hideHeader: true, labelPosition: undefined })}
          >
            Hidden
          </button>
        </Segments>
      </AppearanceRow>
    </>
  );
}
