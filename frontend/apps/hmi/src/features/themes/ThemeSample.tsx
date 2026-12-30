import type { CSSProperties } from "react";
import { appThemeColors, type ThemeFile } from "@uptimehmi/model/themes.ts";

/** A small picture of the app in the colours of a theme. */
export function ThemeSample({ theme }: { theme: ThemeFile }) {
  const style = Object.fromEntries(
    appThemeColors.map((color) => [`--${color}`, theme.colors[color]]),
  );
  return (
    <div
      className="theme-sample"
      role="img"
      aria-label="Preview of the theme"
      style={{ ...style, colorScheme: theme.scheme } as CSSProperties}
    >
      <nav>
        <span>Trends</span>
        <b>Screens</b>
        <span>Alarms</span>
      </nav>
      <div>
        <div className="card">
          <span>Tank level</span>
          <strong style={{ fontSize: 24 }}>64.2 %</strong>
          <small>Updated just now</small>
          <span className="theme-pipe" />
        </div>
        <div className="card">
          <span style={{ color: "var(--green)" }}>Pump running</span>
          <span style={{ color: "var(--red)" }}>High level alarm</span>
          <mark>Selected row</mark>
        </div>
        <span className="theme-button">Save</span>
      </div>
    </div>
  );
}
