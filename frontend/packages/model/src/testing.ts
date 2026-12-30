import { defaultLayout, defaultStyle } from "./screens.ts";

export const page = defaultLayout.pages[0];
export const widget = page.widgets[0];

// Parsed widgets always carry a style, so fixtures get the default one to compare round-trips.
export function styled(w: unknown) {
  return w && typeof w === "object" && !("style" in w) ? { ...w, style: defaultStyle } : w;
}

export function layout(...pages: unknown[]) {
  return { pages, components: [], template: null };
}

export function withWidgets(...widgets: unknown[]) {
  return layout({ ...page, widgets: widgets.map(styled) });
}
