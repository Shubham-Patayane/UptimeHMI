import { X } from "lucide-react";
import {
  maxRadius,
  pageActions,
  type Variant,
  type Widget,
  type WidgetStyle,
} from "@uptimehmi/model/screens.ts";
import { stateKinds } from "@uptimehmi/screens/layout/variants.ts";
import { themeColor } from "@uptimehmi/screens/layout/themeColor.ts";

type ColorKey = "accent" | "fill" | "stroke" | "text";

export function AppearanceFinish({
  widget,
  style,
  set,
  variant,
  numeric,
  colors,
  transparent,
  responsive,
}: {
  widget: Widget;
  style: WidgetStyle;
  set: (patch: Partial<WidgetStyle>, typing?: boolean) => void;
  variant: Variant;
  numeric: boolean;
  colors: Array<[ColorKey, string, string]>;
  transparent: boolean;
  responsive: boolean;
}) {
  return (
    <>
      <div className="sb-appear-colors">
        {colors.map(([key, label, token]) => {
          const value = style[key];
          const custom = !!value && value !== "transparent";
          return (
            <div key={key} className="sb-appear-swatch" data-custom={custom}>
              <input
                type="color"
                aria-label={`${label} color`}
                title={custom ? value : `${label}: theme`}
                value={custom ? value : themeColor(token)}
                onChange={(e) => set({ [key]: e.target.value }, true)}
              />
              <span>{label}</span>
              {custom && (
                <button
                  type="button"
                  aria-label={`${label}: follow theme`}
                  title="Follow theme"
                  onClick={() => set({ [key]: "" })}
                >
                  <X size={11} />
                </button>
              )}
            </div>
          );
        })}
      </div>
      <div className="sb-appear-row">
        <span>Radius</span>
        <input
          type="range"
          aria-label="Corner radius"
          min={0}
          max={maxRadius}
          step={1}
          value={style.radius}
          onChange={(e) => set({ radius: Number(e.target.value) }, true)}
        />
        <output className="mono">{style.radius}</output>
      </div>
      <div className="sb-appear-checks">
        {numeric && (
          <label className="sb-check">
            <input
              type="checkbox"
              checked={style.showUnit ?? true}
              onChange={(e) => set({ showUnit: e.target.checked })}
            />
            Unit
          </label>
        )}
        {widget.kind === "reading" && variant === "card" && (
          <label className="sb-check" title="A faint line of the last 5 minutes behind the value">
            <input
              type="checkbox"
              checked={style.sparkline ?? false}
              onChange={(e) => set({ sparkline: e.target.checked })}
            />
            Sparkline
          </label>
        )}
        {widget.kind === "radial" && (
          <label className="sb-check" title="A 360° ring with the value and label inside">
            <input
              type="checkbox"
              checked={style.ring ?? false}
              onChange={(e) => set({ ring: e.target.checked })}
            />
            Full ring
          </label>
        )}
        {widget.kind === "button" &&
          !(pageActions as readonly string[]).includes(widget.action) && (
            <label
              className="sb-check"
              title="Accent background for the main action; off draws an outlined button"
            >
              <input
                type="checkbox"
                checked={style.filled ?? false}
                onChange={(e) => set({ filled: e.target.checked })}
              />
              Filled
            </label>
          )}
        {(variant === "compact" || variant === "bare") && stateKinds.includes(widget.kind) && (
          <label className="sb-check">
            <input
              type="checkbox"
              checked={style.showState}
              onChange={(e) => set({ showState: e.target.checked })}
            />
            On/Off text
          </label>
        )}
        <label className="sb-check">
          <input
            type="checkbox"
            checked={transparent}
            onChange={(e) =>
              set(
                e.target.checked
                  ? { fill: "transparent", stroke: "transparent" }
                  : { fill: "", stroke: "" },
              )
            }
          />
          No background
        </label>
      </div>
      {responsive && (
        <div className="sb-appear-row">
          <span>Reflow</span>
          <div className="sb-appear-checks" role="group" aria-label="Tablets">
            <label
              className="sb-check"
              title="Take the whole width when the page restacks on a tablet"
            >
              <input
                type="checkbox"
                checked={style.span === "full"}
                onChange={(e) => set({ span: e.target.checked ? "full" : "auto" })}
              />
              Full width
            </label>
          </div>
        </div>
      )}
    </>
  );
}
