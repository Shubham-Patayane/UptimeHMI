import {
  idPattern,
  labelPositions,
  limits,
  maxRadius,
  maxStyleDecimals,
  maxThresholds,
  reflowDevices,
  reflowSpans,
  styleFonts,
  styleIcons,
  styleOptionDefaults,
  styleSizes,
  thresholdOps,
  valueAligns,
  valueFormats,
  valueSizes,
  variants,
} from "../layoutSchema.ts";
import type { ReflowDevice, StyleOptions, ThresholdRule, WidgetStyle } from "../widgetTypes.ts";
import { fields, isRecord, pick, whole } from "./check.ts";

const laterStyle = {
  valueMap: "",
  expression: "",
  variant: "card",
  size: "md",
  accent: "",
  showState: true,
  thresholds: [],
  hideOn: [],
  ...styleOptionDefaults,
};

export function parseOptions(style: Record<string, unknown>): StyleOptions {
  const font = pick(styleFonts, style.font, "Widget font");
  const valueSize = pick(valueSizes, style.valueSize, "Value size");
  const decimals =
    style.decimals === "auto"
      ? "auto"
      : whole(
          style.decimals,
          0,
          maxStyleDecimals,
          `Decimals must be auto or 0–${maxStyleDecimals}`,
        );
  if (typeof style.showUnit !== "boolean") throw new Error("Show unit must be true or false");
  const labelPosition = pick(labelPositions, style.labelPosition, "Label position");
  const align = pick(valueAligns, style.align, "Value alignment");
  if (typeof style.sparkline !== "boolean") throw new Error("Sparkline must be true or false");
  const icon = style.icon === "" ? "" : styleIcons.find((i) => i === style.icon);
  if (icon === undefined) throw new Error("Widget icon must be empty or one of the listed icons");
  if (typeof style.ring !== "boolean") throw new Error("Full ring must be true or false");
  const words = (value: unknown): value is string =>
    typeof value === "string" && value.length <= limits.stateText && !/\p{Cc}/u.test(value);
  if (!words(style.onText) || !words(style.offText)) {
    throw new Error(`On and off text must be up to ${limits.stateText} printable characters`);
  }
  if (typeof style.filled !== "boolean") throw new Error("Filled must be true or false");
  const format = pick(valueFormats, style.format, "Value format");
  const span = pick(reflowSpans, style.span, "Reflow width");
  const options: StyleOptions = {
    font,
    valueSize,
    showUnit: style.showUnit,
    labelPosition,
    align,
    sparkline: style.sparkline,
    icon,
    ring: style.ring,
    onText: style.onText,
    offText: style.offText,
    filled: style.filled,
    format,
    span,
  };
  if (decimals !== "auto") options.decimals = decimals;
  return Object.fromEntries(
    Object.entries(options).filter(
      ([key, value]) => value !== styleOptionDefaults[key as keyof StyleOptions],
    ),
  ) as StyleOptions;
}

export function parseThresholds(raw: unknown): ThresholdRule[] {
  if (!Array.isArray(raw)) throw new Error("Thresholds must be a list");
  if (raw.length > maxThresholds)
    throw new Error(`At most ${maxThresholds} colour limits per widget`);
  return raw.map((item) => {
    const rule = fields(isRecord(item) ? { blink: false, fill: false, ...item } : item, [
      "op",
      "value",
      "color",
      "blink",
      "fill",
    ]);
    const op = thresholdOps.find((o) => o === rule.op);
    if (!op) throw new Error(`Threshold operator must be ${thresholdOps.join(", ")}`);
    if (typeof rule.value !== "number" || !Number.isFinite(rule.value))
      throw new Error("Threshold value must be a number");
    if (
      typeof rule.color !== "string" ||
      !/^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/.test(rule.color)
    ) {
      throw new Error("Threshold color must be a hex color");
    }
    if (typeof rule.blink !== "boolean") throw new Error("Threshold blink must be true or false");
    if (typeof rule.fill !== "boolean") throw new Error("Threshold fill must be true or false");
    return {
      op,
      value: rule.value,
      color: rule.color,
      ...(rule.blink ? { blink: true } : {}),
      ...(rule.fill ? { fill: true } : {}),
    };
  });
}

// Stored in reflowDevices order so equal choices save identically.
export function parseHideOn(raw: unknown): ReflowDevice[] {
  if (
    !Array.isArray(raw) ||
    !raw.every((d, i) => reflowDevices.some((r) => r === d) && raw.indexOf(d) === i)
  ) {
    throw new Error(`Hide on must list ${reflowDevices.join(", ")} at most once each`);
  }
  return reflowDevices.filter((d) => raw.includes(d));
}

export function parseStyle(raw: unknown): WidgetStyle {
  const style = fields(isRecord(raw) ? { ...laterStyle, ...raw } : raw, [
    "fill",
    "stroke",
    "text",
    "radius",
    "hideHeader",
    "valueMap",
    "expression",
    "variant",
    "size",
    "accent",
    "showState",
    "thresholds",
    "hideOn",
    ...Object.keys(styleOptionDefaults),
  ]);
  const hex = (c: unknown) => typeof c === "string" && (c === "" || /^#[0-9a-fA-F]{6}$/.test(c));
  const bg = (c: unknown) => hex(c) || c === "transparent";
  if (!bg(style.fill) || !bg(style.stroke) || !hex(style.text)) {
    throw new Error("Widget colors must be empty or #rrggbb");
  }
  const radius = whole(style.radius, 0, maxRadius, `Corner radius must be 0–${maxRadius} pixels`);
  if (typeof style.hideHeader !== "boolean") throw new Error("Hide header must be true or false");
  if (
    typeof style.valueMap !== "string" ||
    (style.valueMap !== "" && !idPattern.test(style.valueMap))
  ) {
    throw new Error("Value map must be an id or empty");
  }
  const { expression } = style;
  if (
    typeof expression !== "string" ||
    expression.length > limits.expression ||
    /\p{Cc}/u.test(expression)
  ) {
    throw new Error(`Expression must be up to ${limits.expression} printable characters`);
  }
  const variant = variants.find((v) => v === style.variant);
  if (!variant) throw new Error(`Widget variant must be ${variants.join(", ")}`);
  const size = styleSizes.find((s) => s === style.size);
  if (!size) throw new Error(`Widget size must be ${styleSizes.join(", ")}`);
  if (!hex(style.accent)) throw new Error("Accent color must be empty or #rrggbb");
  if (typeof style.showState !== "boolean") throw new Error("Show state must be true or false");
  const thresholds = parseThresholds(style.thresholds);
  const hideOn = parseHideOn(style.hideOn);
  return {
    fill: String(style.fill),
    stroke: String(style.stroke),
    text: String(style.text),
    radius,
    hideHeader: style.hideHeader,
    valueMap: style.valueMap,
    expression,
    variant,
    size,
    accent: String(style.accent),
    showState: style.showState,
    ...(thresholds.length ? { thresholds } : {}),
    ...(hideOn.length ? { hideOn } : {}),
    ...parseOptions(style),
  };
}
