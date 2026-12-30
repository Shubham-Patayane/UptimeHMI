import type { Kind, ValueSize, Variant } from "@uptimehmi/model/screens.ts";

export const variantText: Record<Variant, [string, string]> = {
  card: ["Card", "Header and a large face"],
  compact: ["Compact", "One slim row: label, value and control"],
  bare: ["Bare", "The control alone, no background"],
  tile: ["Tile", "Tinted icon, small caption and a big value"],
  pill: ["Pill", "A rounded badge with the on or off text"],
  status: [
    "Status",
    "Label and status dot, a state line and a big value; a filling limit colours the whole card",
  ],
};
// Kinds that draw no header, tile or button, so a picked icon would never show.
export const iconless: readonly Kind[] = [
  "label",
  "rect",
  "separator",
  "pipe",
  "image",
  "svg",
  "camera",
  "custom",
  "component",
  "embed",
  "nav",
];
// Kinds that show on and off words.
export const wordKinds: readonly Kind[] = ["toggle", "indicator", "led"];
export const sizeText = { sm: "S", md: "M", lg: "L" } as const;
export const valueSizeText: Record<ValueSize, string> = {
  auto: "Auto",
  sm: "S",
  md: "M",
  lg: "L",
  xl: "XL",
};
export const formatText = {
  number: "Number",
  duration: "Duration (seconds as m:ss, h:mm)",
} as const;

// The active state defaults to green for on/off controls, red for alarms and the theme accent elsewhere.
export function accentToken(kind: Kind) {
  if (kind === "alarm") return "--red";
  return kind === "toggle" || kind === "indicator" || kind === "led" || kind === "button"
    ? "--green"
    : "--accent";
}
