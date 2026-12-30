import type { WidgetBehavior } from "./behavior.ts";
import type { WidgetBinds } from "./binds.ts";
import type { CardKind, PackedKind } from "./widgetCards.ts";
import type { Translations } from "./translations.ts";
import {
  buttonActions,
  clockFormats,
  diagramTypes,
  imageFits,
  labelPositions,
  navModes,
  orientations,
  paramTypes,
  projectFonts,
  reflowDevices,
  reflowSpans,
  scalings,
  styleFonts,
  styleIcons,
  styleSizes,
  svgProps,
  thresholdOps,
  trendMinutes,
  valueAligns,
  valueFonts,
  valueFormats,
  valueSizes,
  variants,
} from "./layoutSchema.ts";

/** What a saved layout holds: pages, layers, components and the fields of every widget. */

export type ButtonAction = (typeof buttonActions)[number];
export type Kind = CardKind;

// Layouts may store the plugin id as `kind`. The Widget union keeps `kind: 'custom'` so
// TypeScript can still narrow built-in kinds. Use isPluginWidget for the runtime check.
export type PluginWidget = {
  id: string;
  label: string;
  tag: string;
  layer: string;
  x: number;
  y: number;
  w: number;
  h: number;
  style?: WidgetStyle;
  binds?: WidgetBinds;
  behavior?: WidgetBehavior;
  kind: string;
  plugin: string;
  props: Record<string, CustomProp>;
};
export type DiagramItem = {
  id: string;
  type: (typeof diagramTypes)[number];
  tag: string;
  x: number;
  y: number;
};
export type DiagramPipe = { id: string; from: string; to: string; tag: string };
// An empty selector targets the drawing's root <svg>; otherwise `#id` names one element.
// min–max scales numeric values for opacity and colour blends, bounds the angle for rotate and the shown range for
// visible.
export type SvgBinding = {
  selector: string;
  prop: (typeof svgProps)[number];
  tag: string;
  onColor: string;
  offColor: string;
  min: number;
  max: number;
};
export type CustomProp = string | number | boolean;
// One bar of a bar chart: a numeric tag, an optional caption (empty shows the tag's label) and an optional colour
// (empty follows the accent).
export type ChartBar = { tag: string; label: string; color: string };
export type ChoiceOption = { value: number; label: string };
export type PipePoint = [number, number];
export type Scaling = (typeof scalings)[number];
export type ReflowDevice = (typeof reflowDevices)[number];
export type ReflowSpan = (typeof reflowSpans)[number];
export type Variant = (typeof variants)[number];
export type StyleSize = (typeof styleSizes)[number];
export type ThresholdOp = (typeof thresholdOps)[number];
// `fill` paints the whole widget in the colour instead of tinting it; on/off tags compare as 1 and 0.
export type ThresholdRule = {
  op: ThresholdOp;
  value: number;
  color: string;
  blink?: boolean;
  fill?: boolean;
};
export type StyleFont = (typeof styleFonts)[number];
export type ValueFormat = (typeof valueFormats)[number];
export type ValueSize = (typeof valueSizes)[number];
export type LabelPosition = (typeof labelPositions)[number];
export type ValueAlign = (typeof valueAligns)[number];
export type ProjectFont = (typeof projectFonts)[number];
export type ValueFont = (typeof valueFonts)[number];
export type StyleIcon = (typeof styleIcons)[number];
export type StyleOptions = {
  font?: StyleFont;
  valueSize?: ValueSize;
  decimals?: number;
  showUnit?: boolean;
  labelPosition?: LabelPosition;
  align?: ValueAlign;
  sparkline?: boolean;
  icon?: StyleIcon | "";
  ring?: boolean;
  onText?: string;
  offText?: string;
  filled?: boolean;
  format?: ValueFormat;
  span?: ReflowSpan;
};
// Empty colors follow the theme. Optional on the type so drafts may omit it; parseLayout always fills it in.
// An empty value map shows the raw reading; an empty expression shows the widget's normal text.
// The accent colors the active state (on, filled, pressed); showState adds On/Off text beside a compact control.
export type WidgetStyle = {
  fill: string;
  stroke: string;
  text: string;
  radius: number;
  hideHeader: boolean;
  valueMap: string;
  expression: string;
  variant: Variant;
  size: StyleSize;
  accent: string;
  showState: boolean;
  thresholds?: ThresholdRule[];
  hideOn?: ReflowDevice[];
} & StyleOptions;
// Kinds whose widget carries no fields beyond the common ones.
export type PlainKind = Exclude<
  Kind,
  | "trend"
  | "diagram"
  | "pipe"
  | "nav"
  | "image"
  | "clock"
  | "alarmlist"
  | "table"
  | "embed"
  | "separator"
  | "button"
  | "component"
  | "svg"
  | "camera"
  | "custom"
  | "barchart"
  | "dropdown"
  | "segmented"
  | "stepper"
  | "recipe"
  | PackedKind
>;
export type Widget = {
  id: string;
  label: string;
  tag: string;
  layer: string;
  x: number;
  y: number;
  w: number;
  h: number;
  style?: WidgetStyle;
  binds?: WidgetBinds;
  behavior?: WidgetBehavior;
} & (
  | { kind: PlainKind }
  | { kind: "nav"; target: string; mode: (typeof navModes)[number] }
  | { kind: "button"; action: ButtonAction; target: string; writeValue: number }
  | { kind: "embed"; target: string }
  | { kind: "separator"; orientation: (typeof orientations)[number] }
  | { kind: "image"; src: string; fit: (typeof imageFits)[number] }
  | { kind: "clock"; format: (typeof clockFormats)[number] }
  | { kind: "alarmlist"; maxRows: number }
  | { kind: "table"; columns: string[] }
  | { kind: "trend"; minutes: (typeof trendMinutes)[number] }
  | { kind: "diagram"; items: DiagramItem[]; pipes: DiagramPipe[] }
  | {
      kind: "pipe";
      points: PipePoint[];
      stroke: number;
      color: string;
      reverse: boolean;
      arrows?: true;
    }
  | { kind: "component"; component: string; bindings: Record<string, string> }
  | { kind: "svg"; markup: string; fit: (typeof imageFits)[number]; bindings: SvgBinding[] }
  | { kind: "camera"; url: string; fit: (typeof imageFits)[number]; refreshMs: number }
  | { kind: "custom"; plugin: string; props: Record<string, CustomProp> }
  // `max` tops the shared scale; 0 scales to the largest bar on screen.
  | { kind: "barchart"; bars: ChartBar[]; max: number }
  | { kind: "dropdown" | "segmented"; options: ChoiceOption[] }
  | { kind: "stepper"; step: number }
  // `confirm` asks the operator before the chosen preset loads.
  | { kind: "recipe"; confirm: boolean }
  | { kind: PackedKind; props: Record<string, string | number | boolean> }
);
// A layer with a tag shows at runtime only while that on/off tag is on.
export type Layer = { id: string; name: string; tag: string; locked: boolean };
export type Page = {
  id: string;
  name: string;
  width: number;
  height: number;
  scaling?: Scaling;
  useTemplate: boolean;
  layers: Layer[];
  widgets: Widget[];
};
export type Param = {
  id: string;
  name: string;
  type: (typeof paramTypes)[number];
  writable: boolean;
};
export type Component = {
  id: string;
  name: string;
  width: number;
  height: number;
  params: Param[];
  layers: Layer[];
  widgets: Widget[];
};
// Shared chrome drawn beneath every page that uses it; see anchorTemplate for how it fits larger pages.
export type Template = { width: number; height: number; layers: Layer[]; widgets: Widget[] };
// The project theme recolours every screen. Empty colours keep the app's own; widget colours and a widget radius other
// than the default still win.
export type ScreenTheme = {
  accent: string;
  background: string;
  surface: string;
  text: string;
  radius: number;
};
// `font` is left out while it is Inter, `valueFont` while it follows the project font, `theme` while it is the default.
export type Layout = {
  pages: Page[];
  components: Component[];
  template: Template | null;
  font?: ProjectFont;
  valueFont?: ValueFont;
  theme?: ScreenTheme;
  translations?: Translations;
};
