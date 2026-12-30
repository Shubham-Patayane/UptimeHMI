import { cardAccepts, cardKinds, cardOf, widgetCards } from "./widgetCards.ts";
import type { Tag } from "./tags.ts";
import {
  baseLayer as schemaBase,
  choiceKinds,
  defaultStyle as schemaStyle,
  defaultTheme as schemaTheme,
  pageActions,
  paramPrefix,
  pluginPattern,
} from "./layoutSchema.ts";
import type {
  ButtonAction,
  Kind,
  PluginWidget,
  WidgetStyle,
  Layer,
  Page,
  Param,
  ScreenTheme,
} from "./widgetTypes.ts";

export const kinds: readonly Kind[] = cardKinds();

export function isPluginKind(kind: string): boolean {
  return kind === "custom" || (pluginPattern.test(kind) && !kinds.includes(kind as Kind));
}

export function isPluginWidget(widget: { kind?: string }): widget is PluginWidget {
  return typeof widget.kind === "string" && isPluginKind(widget.kind);
}
export const defaultSize: Record<Kind, readonly [number, number]> = Object.fromEntries(
  widgetCards.map((card) => [card.kind, card.size]),
) as Record<Kind, readonly [number, number]>;
// Tagless kinds carry no binding: a label shows its own text, a frame only groups an area, a page link opens a page.
// Alarm lists, tables and bar charts read many tags at once, so they hold no single binding either.
// A component instance binds each of its parameters instead, and an SVG drawing binds each of its elements.
// A custom widget is not tagless: its tag is optional and may be of any type. A preset picker loads project presets.
export const taglessKinds: readonly Kind[] = widgetCards
  .filter((card) => card.bind === "none")
  .map((card) => card.kind as Kind);
// Cards with bind `any` or `optional` accept any tag type. Custom stays optional and is listed on its card.
const anyTagKinds: readonly Kind[] = widgetCards
  .filter((card) => card.bind === "any" || card.bind === "optional")
  .map((card) => card.kind as Kind);
export const defaultStyle: WidgetStyle = { ...schemaStyle, variant: "card", size: "md" };
export const defaultTheme: ScreenTheme = { ...schemaTheme };

export const baseLayer: Layer = { ...schemaBase };

export function blankPage(id: string, name: string): Page {
  return {
    id,
    name,
    width: 1280,
    height: 800,
    scaling: "reflow",
    useTemplate: true,
    layers: [{ ...baseLayer }],
    widgets: [],
  };
}

// Stands in for a parameter wherever a tag is checked, so component widgets validate like page widgets.
export function paramTag(param: Param): Tag {
  return {
    id: paramPrefix + param.id,
    label: param.name,
    unit: "",
    type: param.type,
    min: 0,
    max: param.type === "boolean" ? 1 : 100,
    writable: param.writable,
  };
}

export function bindingAccepts(param: Param, tag: Tag): boolean {
  return tag.type === param.type && (!param.writable || tag.writable);
}

export function acceptsTag(kind: string, tag: Tag): boolean {
  if (isPluginKind(kind)) return true;
  if (!kinds.includes(kind as Kind)) return false;
  const packed = cardOf(kind);
  if (packed?.packed) return cardAccepts(kind, tag);
  if ((taglessKinds as readonly string[]).includes(kind)) return false;
  if ((anyTagKinds as readonly string[]).includes(kind)) return true;
  if ((choiceKinds as readonly string[]).includes(kind)) return tag.writable;
  const type =
    kind === "indicator" ||
    kind === "toggle" ||
    kind === "button" ||
    kind === "alarm" ||
    kind === "led"
      ? "boolean"
      : "number";
  const control =
    kind === "toggle" ||
    kind === "setpoint" ||
    kind === "button" ||
    kind === "slider" ||
    kind === "stepper" ||
    kind === "textinput";
  return tag.type === type && (!control || tag.writable);
}

// Page buttons ignore their tag; a write button may set any writable tag, numeric or on/off.
export function buttonAccepts(action: ButtonAction, tag: Tag): boolean {
  if ((pageActions as readonly string[]).includes(action)) return true;
  return action === "write" ? tag.writable : acceptsTag("button", tag);
}

// Left-to-right rows with a 20px margin and gap; a row wraps when the next box would cross the right margin.
export function placeInRows(
  sizes: ReadonlyArray<readonly [number, number]>,
  width: number,
): Array<[number, number]> {
  let x = 20;
  let y = 20;
  let row = 0;
  return sizes.map(([w, h]) => {
    if (x > 20 && x + w > width - 20) {
      x = 20;
      y += row + 20;
      row = 0;
    }
    const spot: [number, number] = [x, y];
    x += w + 20;
    row = Math.max(row, h);
    return spot;
  });
}
