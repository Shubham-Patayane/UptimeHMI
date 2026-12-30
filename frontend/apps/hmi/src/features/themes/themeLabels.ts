import type { ThemeColor } from "@uptimehmi/model/themes.ts";

/** The colours of a theme in words. */
export const labels: Record<ThemeColor, string> = {
  bg: "Page",
  panel: "Cards",
  line: "Borders",
  soft: "Highlight",
  text: "Text",
  muted: "Quiet text",
  accent: "Accent",
  primary: "Main button",
  "primary-hover": "Main button, pointed at",
  "on-primary": "Main button text",
  green: "Good",
  red: "Alarm",
  pipe: "Pipes",
  rail: "Menu",
  "rail-text": "Menu text",
  "rail-line": "Menu lines",
};
/** How the form groups them. */
export const groups: Array<[string, ThemeColor[]]> = [
  ["Surfaces", ["bg", "panel", "line", "soft"]],
  ["Text and buttons", ["text", "muted", "accent", "primary", "primary-hover", "on-primary"]],
  ["Status and pipes", ["green", "red", "pipe"]],
  ["Side menu", ["rail", "rail-text", "rail-line"]],
];
