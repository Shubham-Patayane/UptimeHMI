import type { ComponentType, ReactNode } from "react";
import {
  Activity,
  AppWindow,
  ArrowLeftRight,
  ArrowRightToLine,
  ArrowUpRight,
  Battery,
  BatteryMedium,
  Bell,
  Blend,
  Blocks,
  Box,
  ChartColumn,
  ChartSpline,
  ChevronsUpDown,
  CircleCheck,
  ClipboardList,
  Columns3,
  Diff,
  TextCursor,
  CircleDot,
  CircleGauge,
  Clock,
  Coffee,
  Cog,
  Cpu,
  Cylinder,
  Database,
  Donut,
  Droplet,
  Fan,
  Flame,
  FlaskConical,
  Funnel,
  Gauge,
  GitCommitHorizontal,
  Image,
  Layers,
  Lightbulb,
  Minus,
  Package,
  Plus,
  Power,
  Puzzle,
  Settings,
  Settings2,
  Shapes,
  Siren,
  SeparatorHorizontal,
  SlidersHorizontal,
  SlidersVertical,
  Square,
  Table,
  TextCursorInput,
  Thermometer,
  Timer,
  ToggleRight,
  TriangleAlert,
  Type,
  Video,
  Waypoints,
  Wind,
  Workflow,
  Zap,
  Scan,
} from "lucide-react";
import { findWidget } from "@uptimehmi/widget-sdk";
import type { Source } from "@uptimehmi/model/opc.ts";
import type { Kind, StyleIcon, Widget, WidgetStyle } from "@uptimehmi/model/screens.ts";
import { cardOf, widgetCards, type CardGroup } from "@uptimehmi/model/widgetCards.ts";
import type { Tag, Value } from "@uptimehmi/model/tags.ts";
import type { TrendFeed } from "../layout/trend.ts";
import { schematicIcons } from "./drawn/schematicIcons.tsx";

// Components are listed per layout, so their group never appears in the built-in palette.
export type WidgetGroup = CardGroup;

export type WidgetRenderProps = {
  widget: Widget;
  tag: Tag;
  source: Source;
  value: Value;
  write?: (id: string, value: Value) => Promise<void>;
  feed: TrendFeed;
};

export type WidgetSpec = {
  kind: Kind;
  label: string;
  group: WidgetGroup;
  icon: ComponentType<{ size?: number }>;
  render?: (props: WidgetRenderProps) => ReactNode;
};

export const widgetGroups: readonly WidgetGroup[] = [
  "P&ID",
  "Schematic",
  "Instruments",
  "Controls",
  "Charts",
  "Custom",
];

const builtinSpecs: WidgetSpec[] = [
  { kind: "diagram", label: "Diagram", group: "P&ID", icon: Workflow },
  { kind: "tank", label: "Tank", group: "P&ID", icon: Cylinder },
  { kind: "valve", label: "Valve", group: "P&ID", icon: GitCommitHorizontal },
  { kind: "heater", label: "Heater", group: "P&ID", icon: Flame },
  { kind: "blower", label: "Blower", group: "P&ID", icon: Fan },
  { kind: "pump", label: "Pump", group: "P&ID", icon: Cog },
  { kind: "pipe", label: "Pipe", group: "P&ID", icon: Waypoints },
  { kind: "silo", label: "Silo", group: "P&ID", icon: Database },
  { kind: "vessel", label: "Vessel", group: "P&ID", icon: FlaskConical },
  { kind: "motor", label: "Motor", group: "P&ID", icon: Zap },
  { kind: "mixer", label: "Mixer", group: "P&ID", icon: Blend },
  { kind: "compressor", label: "Compressor", group: "P&ID", icon: Wind },
  { kind: "heatexchanger", label: "Heat exchanger", group: "P&ID", icon: ArrowLeftRight },
  { kind: "filter", label: "Filter", group: "P&ID", icon: Funnel },
  { kind: "checkvalve", label: "Check valve", group: "P&ID", icon: ArrowRightToLine },
  { kind: "controlvalve", label: "Control valve", group: "P&ID", icon: Settings2 },
  { kind: "sensor", label: "Sensor", group: "P&ID", icon: CircleGauge },
  { kind: "label", label: "Label", group: "P&ID", icon: Type },
  { kind: "rect", label: "Area frame", group: "P&ID", icon: Square },
  { kind: "image", label: "Image", group: "P&ID", icon: Image },
  { kind: "separator", label: "Separator", group: "P&ID", icon: SeparatorHorizontal },
  { kind: "embed", label: "Embedded page", group: "P&ID", icon: AppWindow },
  { kind: "gauge", label: "Gauge", group: "Instruments", icon: Gauge },
  { kind: "radial", label: "Radial gauge", group: "Instruments", icon: Donut },
  { kind: "camera", label: "Camera", group: "Instruments", icon: Video },
  { kind: "bar", label: "Bar", group: "Instruments", icon: Minus },
  { kind: "reading", label: "Reading", group: "Instruments", icon: TextCursorInput },
  { kind: "indicator", label: "Indicator", group: "Instruments", icon: Lightbulb },
  { kind: "led", label: "Pilot light", group: "Instruments", icon: CircleDot },
  { kind: "progress", label: "Progress bar", group: "Instruments", icon: BatteryMedium },
  { kind: "alarm", label: "Alarm", group: "Instruments", icon: Siren },
  { kind: "clock", label: "Clock", group: "Instruments", icon: Clock },
  { kind: "alarmlist", label: "Alarm list", group: "Instruments", icon: Bell },
  { kind: "toggle", label: "Toggle", group: "Controls", icon: ToggleRight },
  { kind: "setpoint", label: "Setpoint", group: "Controls", icon: SlidersHorizontal },
  { kind: "slider", label: "Analog slider", group: "Controls", icon: SlidersVertical },
  { kind: "button", label: "Button", group: "Controls", icon: Power },
  { kind: "dropdown", label: "Dropdown", group: "Controls", icon: ChevronsUpDown },
  { kind: "segmented", label: "Segmented control", group: "Controls", icon: Columns3 },
  { kind: "stepper", label: "Stepper", group: "Controls", icon: Diff },
  { kind: "textinput", label: "Number input", group: "Controls", icon: TextCursor },
  { kind: "recipe", label: "Preset picker", group: "Controls", icon: ClipboardList },
  { kind: "nav", label: "Page link", group: "Controls", icon: ArrowUpRight },
  { kind: "trend", label: "Trend", group: "Charts", icon: ChartSpline },
  { kind: "table", label: "Data table", group: "Charts", icon: Table },
  { kind: "barchart", label: "Bar chart", group: "Charts", icon: ChartColumn },
  { kind: "svg", label: "SVG drawing", group: "Custom", icon: Shapes },
  { kind: "custom", label: "Custom plugin", group: "Custom", icon: Blocks },
  { kind: "badge", label: "Badge", group: "Instruments", icon: CircleCheck },
  { kind: "sightglass", label: "Sight glass", group: "P&ID", icon: Scan },
  { kind: "component", label: "Component", group: "Components", icon: Puzzle },
];

const registry = new Map<string, WidgetSpec>(builtinSpecs.map((spec) => [spec.kind, spec]));

export function getWidgetSpec(kind: Kind): WidgetSpec | undefined {
  const known = registry.get(kind);
  const card = cardOf(kind);
  if (known)
    return card
      ? {
          ...known,
          label: card.title,
          group: card.group === "Components" ? known.group : card.group,
        }
      : known;
  if (!card) return undefined;
  const drawing = schematicIcons[kind];
  return {
    kind,
    label: card.title,
    group: card.group === "Components" ? "Custom" : card.group,
    icon: drawing ?? Blocks,
  };
}

export const icons = new Proxy({} as Record<Kind, WidgetSpec["icon"]>, {
  get: (_, key: string) => getWidgetSpec(key as Kind)?.icon ?? findWidget(key)?.icon ?? Plus,
});

export const styleIconParts: Record<StyleIcon, WidgetSpec["icon"]> = {
  droplet: Droplet,
  flame: Flame,
  thermometer: Thermometer,
  gauge: Gauge,
  zap: Zap,
  box: Box,
  layers: Layers,
  timer: Timer,
  coffee: Coffee,
  fan: Fan,
  package: Package,
  activity: Activity,
  wind: Wind,
  power: Power,
  "alert-triangle": TriangleAlert,
  "check-circle": CircleCheck,
  clock: Clock,
  cpu: Cpu,
  battery: Battery,
  settings: Settings,
};

// The icon a widget picked in its appearance, else the one for its kind.
export const widgetIcon = (widget: { kind: string; style?: WidgetStyle }) =>
  widget.style?.icon ? styleIconParts[widget.style.icon] : icons[widget.kind as Kind];

export function listWidgetGroups(): { group: WidgetGroup; items: WidgetSpec[] }[] {
  return widgetGroups
    .map((group) => ({
      group,
      items: widgetCards
        .filter((card) => card.group === group && card.kind !== "component")
        .flatMap((card) => {
          const spec = getWidgetSpec(card.kind as Kind);
          return spec ? [spec] : [];
        }),
    }))
    .filter((entry) => entry.items.length > 0);
}
