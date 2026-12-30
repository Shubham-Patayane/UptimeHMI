import { X } from "lucide-react";
import { defaultTheme, maxRadius, type ScreenTheme } from "@uptimehmi/model/screens.ts";
import { themePreset, themePresets } from "@uptimehmi/screens/layout/variants.ts";
import { InspectorSection } from "./InspectorSection.tsx";
import { themeColor } from "@uptimehmi/screens/layout/themeColor.ts";

const themeColors: Array<[keyof ScreenTheme, string, string]> = [
  ["accent", "Accent", "--accent"],
  ["background", "Page", "--bg"],
  ["surface", "Cards", "--panel"],
  ["text", "Text", "--text"],
];

// Colours every screen of the project follows; `onChange` receives undefined once it matches the default again.
export function ThemeSection({
  theme = defaultTheme,
  onChange,
}: {
  theme?: ScreenTheme;
  onChange: (next: ScreenTheme | undefined, typing?: boolean) => void;
}) {
  const set = (patch: Partial<ScreenTheme>, typing = false) => {
    const next = { ...theme, ...patch };
    onChange(themePreset(next) === "Default" ? undefined : next, typing);
  };
  const preset = themePreset(theme);
  return (
    <InspectorSection title="Project theme" className="sb-appear">
      <label>
        Preset
        <select value={preset ?? ""} onChange={(e) => set(themePresets[e.target.value] ?? theme)}>
          {!preset && <option value="">Custom</option>}
          {Object.keys(themePresets).map((name) => (
            <option key={name} value={name}>
              {name}
            </option>
          ))}
        </select>
      </label>
      <div className="sb-appear-colors">
        {themeColors.map(([key, label, token]) => {
          const value = String(theme[key]);
          return (
            <div key={key} className="sb-appear-swatch" data-custom={!!value}>
              <input
                type="color"
                aria-label={`Theme ${label.toLowerCase()} color`}
                title={value || `${label}: app theme`}
                value={value || themeColor(token)}
                onChange={(e) => set({ [key]: e.target.value }, true)}
              />
              <span>{label}</span>
              {value && (
                <button
                  type="button"
                  aria-label={`${label}: follow the app theme`}
                  title="Follow the app theme"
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
          aria-label="Theme corner radius"
          min={0}
          max={maxRadius}
          step={1}
          value={theme.radius}
          onChange={(e) => set({ radius: Number(e.target.value) }, true)}
        />
        <output className="mono">{theme.radius}</output>
      </div>
      <small>
        Every widget follows the theme unless it sets its own colours or a radius other than 10.
      </small>
    </InspectorSection>
  );
}
