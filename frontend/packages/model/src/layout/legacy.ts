import { cardOf, defaultProps } from "../widgetCards.ts";
import { defaultButton, limits, tallKinds } from "../layoutSchema.ts";
import { baseLayer, defaultStyle, placeInRows } from "../model.ts";
import { isRecord } from "./check.ts";

export function legacyHeight(kind: unknown) {
  return kind === "diagram"
    ? 360
    : kind === "trend"
      ? 300
      : (tallKinds as readonly string[]).includes(kind as string)
        ? 240
        : 180;
}

// Pages saved before the canvas had no size: lay their 3-column grid out on a 1280px screen.
export function upgradePage(raw: unknown): unknown {
  if (!raw || typeof raw !== "object" || Array.isArray(raw) || Object.hasOwn(raw, "width"))
    return raw;
  const { widgets, ...page } = raw as Record<string, unknown>;
  if (
    !Array.isArray(widgets) ||
    !widgets.every((w) => w && typeof w === "object" && !Array.isArray(w))
  )
    return raw;
  const sizes = widgets.map((w: Record<string, unknown>): [number, number] => {
    const span = w.span === 2 || w.span === 3 ? w.span : 1;
    return [span * 400 + (span - 1) * 20, legacyHeight(w.kind)];
  });
  const spots = placeInRows(sizes, 1280);
  const bottom = Math.max(0, ...spots.map(([, y], i) => y + sizes[i][1]));
  const height = Math.min(limits.screenHeight.max, Math.max(800, bottom + 20));
  return {
    ...page,
    width: 1280,
    height,
    layers: [{ ...baseLayer }],
    widgets: widgets.map((widget: Record<string, unknown>, i) => {
      // A full 24-widget legacy page can outgrow the tallest screen; stack the overflow at the bottom.
      const y = Math.min(spots[i][1], height - sizes[i][1]);
      const placed: Record<string, unknown> = {
        ...widget,
        layer: baseLayer.id,
        x: spots[i][0],
        y,
        w: sizes[i][0],
        h: sizes[i][1],
      };
      delete placed.span;
      return placed;
    }),
  };
}

// Pages saved before scaling, widget appearance, pop-up page links, button actions and templates existed take the
// defaults. A page shows the template unless switched off, which changes nothing until a template is created.
export function withDefaults(raw: unknown): unknown {
  if (!isRecord(raw)) return raw;
  const page: Record<string, unknown> = { scaling: "fit-width", useTemplate: true, ...raw };
  if (!Array.isArray(page.widgets)) return page;
  return {
    ...page,
    widgets: Array.from(page.widgets, (w: unknown) => {
      if (!isRecord(w)) return w;
      const styled = Object.hasOwn(w, "style") ? w : { ...w, style: { ...defaultStyle } };
      if (w.kind === "button") return { ...defaultButton, ...styled };
      const packed = typeof w.kind === "string" ? cardOf(w.kind) : undefined;
      if (packed?.packed && !Object.hasOwn(w, "props"))
        return { ...styled, props: defaultProps(packed) };
      return w.kind === "nav" && !Object.hasOwn(w, "mode") ? { ...styled, mode: "page" } : styled;
    }),
  };
}
