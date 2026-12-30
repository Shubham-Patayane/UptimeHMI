import {
  defaultStyle,
  defaultTheme,
  type Kind,
  type Layout,
  type ProjectFont,
  type ScreenTheme,
  type StyleFont,
  type StyleOptions,
  type StyleSize,
  type Variant,
  type WidgetStyle,
} from "@uptimehmi/model/screens.ts";

// Kinds that can draw a slim row or a bare control; every other kind always draws its card.
export const variantKinds: readonly Kind[] = [
  "toggle",
  "button",
  "setpoint",
  "slider",
  "reading",
  "indicator",
  "led",
  "progress",
  "bar",
  "alarm",
  "radial",
  "nav",
  "dropdown",
  "segmented",
  "stepper",
  "textinput",
  "recipe",
];
// Looks that only some kinds draw; elsewhere they fall back to the card.
export const variantOnly: Partial<Record<Variant, readonly Kind[]>> = {
  tile: ["reading"],
  pill: ["indicator"],
  status: ["reading", "indicator"],
};
// New controls and small indicators start compact so a panel of many stays readable; saved widgets keep their style.
export const compactByDefault: readonly Kind[] = [
  "toggle",
  "button",
  "setpoint",
  "slider",
  "indicator",
  "led",
  "progress",
  "dropdown",
  "segmented",
  "stepper",
  "textinput",
  "recipe",
];
// Kinds whose state is on/off, so the On/Off text option applies.
export const stateKinds: readonly Kind[] = ["toggle", "indicator", "led", "alarm"];
export const sizeScale: Record<StyleSize, number> = { sm: 0.85, md: 1, lg: 1.25 };
// The CSS font stacks in css/themes.css behind each font choice.
export const fontStacks: Record<Exclude<StyleFont, "theme"> | ProjectFont, string> = {
  inter: "var(--sans)",
  system: "var(--system)",
  mono: "var(--mono)",
  condensed: "var(--condensed)",
  roboto: "var(--roboto)",
  plex: "var(--plex)",
  grotesk: "var(--grotesk)",
  barlow: "var(--barlow)",
  jetbrains: "var(--jetbrains)",
};
export const fontNames: Record<keyof typeof fontStacks, string> = {
  inter: "Inter",
  system: "System UI",
  mono: "Geist Mono",
  condensed: "Roboto Condensed",
  roboto: "Roboto",
  plex: "IBM Plex Sans",
  grotesk: "Space Grotesk",
  barlow: "Barlow",
  jetbrains: "JetBrains Mono",
};
// A fixed value size in a card face, and the matching factor for the slimmer compact row and the radial ring.
const valueSizeVars = {
  sm: ["18px", 0.9],
  md: ["26px", 1.1],
  lg: ["36px", 1.3],
  xl: ["50px", 1.55],
} as const;

export function newStyle(kind: Kind): WidgetStyle {
  return { ...defaultStyle, variant: compactByDefault.includes(kind) ? "compact" : "card" };
}

export function variantOf(widget: { kind: Kind; style?: WidgetStyle }): Variant {
  const variant = variantKinds.includes(widget.kind) ? (widget.style?.variant ?? "card") : "card";
  const only = variantOnly[variant];
  return only && !only.includes(widget.kind) ? "card" : variant;
}

export const variantsFor = (kind: Kind, all: readonly Variant[]) =>
  all.filter((v) => variantOnly[v]?.includes(kind) ?? true);

// Words a widget shows for its on and off states.
export const stateWords = (style?: StyleOptions): [string, string] => [
  style?.onText || "On",
  style?.offText || "Off",
];

// Box-level appearance for compact and bare widgets; the editor and the runtime share it through `placement`.
export function variantVars(widget: { kind: Kind; style?: WidgetStyle }): Record<string, string> {
  const style = widget.style;
  if (!style) return {};
  const vars: Record<string, string> = {};
  if (style.accent) vars["--item-accent"] = style.accent;
  if (style.size !== "md") vars["--item-scale"] = String(sizeScale[style.size]);
  const variant = variantOf(widget);
  if (variant === "compact") vars["--item-pad"] = "0 10px";
  if (variant === "status") vars["--item-pad"] = "10px 14px";
  // Tiles and pills sit on a frame or the page like a bare control.
  if (variant === "bare" || variant === "tile" || variant === "pill") {
    vars["--item-pad"] = "0";
    vars["--item-shadow"] = "none";
    if (!style.fill) vars["--item-fill"] = "transparent";
    if (!style.stroke) vars["--item-stroke"] = "transparent";
  }
  return vars;
}

// Display options for every value a widget shows; unset ones leave screens.css to its theme defaults.
export function optionVars(style: StyleOptions): Record<string, string> {
  const vars: Record<string, string> = {};
  if (style.font && style.font !== "theme") vars["--item-font"] = fontStacks[style.font];
  if (style.valueSize && style.valueSize !== "auto") {
    const [size, factor] = valueSizeVars[style.valueSize];
    vars["--value-size"] = size;
    vars["--value-k"] = String(factor);
  }
  if (style.showUnit === false) vars["--unit-display"] = "none";
  if (style.labelPosition === "bottom") vars["--head-order"] = "1";
  if (style.align) vars["--value-align"] = style.align;
  return vars;
}

export const themePresets: Record<string, ScreenTheme> = {
  Default: defaultTheme,
  Warm: {
    accent: "#b0602e",
    background: "#f3ede4",
    surface: "#fffaf3",
    text: "#2e2016",
    radius: 14,
  },
  Slate: {
    accent: "#4a5d78",
    background: "#eceff3",
    surface: "#ffffff",
    text: "#1e2733",
    radius: 8,
  },
  "Dark industrial": {
    accent: "#f0a03c",
    background: "#16191d",
    surface: "#22272d",
    text: "#e6e9ec",
    radius: 6,
  },
  "Dark orange": {
    accent: "#f26b1d",
    background: "#111111",
    surface: "#1b1b1b",
    text: "#ececec",
    radius: 8,
  },
};

// Relative luminance (0 black – 1 white) of #rgb, #rrggbb or #rrggbbaa, ignoring alpha.
function luminance(hex: string): number {
  const digits = hex.length === 4 ? hex.slice(1).replace(/./g, "$&$&") : hex.slice(1, 7);
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(digits.slice(i, i + 2), 16) / 255);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export const darkTheme = (theme?: ScreenTheme) =>
  !!theme?.background && luminance(theme.background) < 0.35;

// Text that stays legible on a widget filled with `color`.
export const readableOn = (color: string) => (luminance(color) > 0.6 ? "#111111" : "#ffffff");

// Kinds whose `expression` replaces the value they show; an indicator's only in its status look.
export const expressionKind = (widget: { kind: Kind; style?: WidgetStyle }) =>
  widget.kind === "reading" ||
  widget.kind === "label" ||
  (widget.kind === "indicator" && variantOf(widget) === "status");

// The project fonts as the stage's font tokens; numbers follow the project font unless a number font is set.
export function screenFontVars(layout: Pick<Layout, "font" | "valueFont">): Record<string, string> {
  const vars: Record<string, string> = {};
  if (layout.font && layout.font !== "inter") vars["--screen-font"] = fontStacks[layout.font];
  if (layout.valueFont && layout.valueFont !== "theme")
    vars["--screen-value-font"] = fontStacks[layout.valueFont];
  return vars;
}

export const themePreset = (theme: ScreenTheme = defaultTheme) =>
  Object.keys(themePresets).find((name) =>
    (Object.keys(defaultTheme) as Array<keyof ScreenTheme>).every(
      (key) => themePresets[name][key] === theme[key],
    ),
  );

// The project theme as the app's own colour tokens, set on the stage so every widget on it follows. Muted text,
// borders and hover tints derive from the themed colours so they stay readable on any surface.
export function themeVars(theme?: ScreenTheme): Record<string, string> {
  if (!theme) return {};
  const vars: Record<string, string> = {};
  if (theme.accent) {
    vars["--accent"] = theme.accent;
    vars["--primary"] = theme.accent;
    vars["--primary-hover"] = `color-mix(in srgb, ${theme.accent} 85%, #000)`;
  }
  if (theme.background) {
    vars["--bg"] = theme.background;
    vars["--screen-bg"] = theme.background;
  }
  if (theme.surface) vars["--panel"] = theme.surface;
  if (theme.text) vars["--text"] = theme.text;
  if (theme.text || theme.surface) {
    vars["--muted"] = "color-mix(in srgb, var(--text) 62%, var(--panel))";
    vars["--line"] = "color-mix(in srgb, var(--text) 14%, var(--panel))";
    vars["--pipe"] = "color-mix(in srgb, var(--text) 24%, var(--panel))";
  }
  // The light app theme's status colours are too dim on a dark page; these are the dark app theme's.
  if (darkTheme(theme)) {
    vars["--green"] = "#4ad5ac";
    vars["--red"] = "#ff8585";
  }
  if (theme.accent || theme.surface)
    vars["--soft"] = "color-mix(in srgb, var(--accent) 10%, var(--panel))";
  if (theme.radius !== defaultTheme.radius) vars["--theme-radius"] = `${theme.radius}px`;
  return vars;
}
