import {
  defaultStyle,
  limits,
  styleFonts,
  styleIcons,
  styleOptionDefaults,
  taglessKinds,
  valueSizes,
  type Page,
  type Widget,
  type WidgetStyle,
} from "@uptimehmi/model/screens.ts";
import { variantOf } from "@uptimehmi/screens/layout/variants.ts";
import { withVariant } from "@uptimehmi/screens/layout/variantHeight.ts";
import { AppearanceFinish } from "./AppearanceFinish.tsx";
import { AppearanceNumber } from "./AppearanceNumber.tsx";
import { AppearanceRow, Segments } from "./AppearanceRow.tsx";
import { AppearanceShape } from "./AppearanceShape.tsx";
import { FontOption } from "./FontOption.tsx";
import { ThresholdEditor } from "./ThresholdEditor.tsx";
import { iconless, wordKinds, valueSizeText, accentToken } from "./appearanceText.ts";
import { InspectorSection } from "./InspectorSection.tsx";

type ColorKey = "accent" | "fill" | "stroke" | "text";

// Display options at their default leave the style, matching what a save keeps.
function withoutDefaults(style: WidgetStyle): WidgetStyle {
  return Object.fromEntries(
    Object.entries(style).filter(
      ([key, value]) =>
        value !== undefined &&
        !(
          key in styleOptionDefaults &&
          value === styleOptionDefaults[key as keyof typeof styleOptionDefaults]
        ),
    ),
  ) as WidgetStyle;
}

/** Everything about how a widget looks. */
export function AppearanceSection({
  widget,
  surface,
  onChange,
  responsive = false,
}: {
  widget: Widget;
  surface: Page;
  onChange: (next: Widget, typing?: boolean) => void;
  responsive?: boolean;
}) {
  const style = widget.style ?? defaultStyle;
  const set = (patch: Partial<WidgetStyle>, typing = false) =>
    onChange({ ...widget, style: withoutDefaults({ ...style, ...patch }) }, typing);
  const transparent = style.fill === "transparent";
  const variant = variantOf(widget);
  const valued = !taglessKinds.includes(widget.kind);
  const numeric = valued || widget.kind === "barchart";

  const colors: Array<[ColorKey, string, string]> = [
    ["accent", "Accent", accentToken(widget.kind)],
    ["fill", "Fill", "--panel"],
    ["stroke", "Border", "--line"],
    ["text", "Text", "--text"],
  ];
  return (
    <>
      <InspectorSection title="Look" className="sb-appear">
        <AppearanceShape
          widget={widget}
          style={style}
          variant={variant}
          setVariant={(next) => onChange(withVariant(widget, next, surface))}
          set={set}
        />
        <AppearanceRow name="Font">
          <select
            aria-label="Font"
            value={style.font ?? "theme"}
            onChange={(e) => set({ font: styleFonts.find((f) => f === e.target.value) })}
          >
            {styleFonts.map((f) =>
              f === "theme" ? (
                <option key={f} value={f}>
                  Project font
                </option>
              ) : (
                <FontOption key={f} font={f} />
              ),
            )}
          </select>
        </AppearanceRow>
        {(numeric || widget.kind === "label") && (
          <AppearanceRow name={widget.kind === "label" ? "Text" : "Value"}>
            <Segments label={widget.kind === "label" ? "Text size" : "Value size"}>
              {valueSizes.map((s) => (
                <button
                  key={s}
                  type="button"
                  aria-pressed={(style.valueSize ?? "auto") === s}
                  title={s === "auto" ? "Scale with the widget" : undefined}
                  onClick={() => set({ valueSize: s })}
                >
                  {valueSizeText[s]}
                </button>
              ))}
            </Segments>
          </AppearanceRow>
        )}
        {!iconless.includes(widget.kind) && (
          <AppearanceRow name="Icon">
            <select
              aria-label="Icon"
              title="Shown on the card header, a tile or before a button's label"
              value={style.icon ?? ""}
              onChange={(e) => set({ icon: styleIcons.find((i) => i === e.target.value) ?? "" })}
            >
              <option value="">Widget default</option>
              {styleIcons.map((i) => (
                <option key={i} value={i}>
                  {i.replace("-", " ")}
                </option>
              ))}
            </select>
          </AppearanceRow>
        )}
        {wordKinds.includes(widget.kind) && (
          <AppearanceRow name="On / Off">
            <div className="sb-box">
              <input
                aria-label="On text"
                placeholder="On"
                maxLength={limits.stateText}
                value={style.onText ?? ""}
                onChange={(e) => set({ onText: e.target.value }, true)}
              />
              <input
                aria-label="Off text"
                placeholder="Off"
                maxLength={limits.stateText}
                value={style.offText ?? ""}
                onChange={(e) => set({ offText: e.target.value }, true)}
              />
            </div>
          </AppearanceRow>
        )}
        {numeric && <AppearanceNumber widget={widget} style={style} variant={variant} set={set} />}
        <AppearanceFinish
          widget={widget}
          style={style}
          set={set}
          variant={variant}
          numeric={numeric}
          colors={colors}
          transparent={transparent}
          responsive={responsive}
        />
      </InspectorSection>
      {!taglessKinds.includes(widget.kind) && (
        <ThresholdEditor
          rules={style.thresholds ?? []}
          onChange={(thresholds) => set({ thresholds })}
        />
      )}
    </>
  );
}
