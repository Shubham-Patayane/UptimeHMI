export * from "./model.ts";
export * from "./widgetTypes.ts";
export {
  buttonActions,
  clockFormats,
  defaultButton,
  diagramTypes,
  grid,
  imageFits,
  labelPositions,
  limits,
  maxRadius,
  maxStyleDecimals,
  maxThresholds,
  navModes,
  orientations,
  pageActions,
  paramPrefix,
  paramTypes,
  projectFonts,
  reflowDevices,
  reflowSpans,
  scalings,
  screenSizes,
  styleFonts,
  styleIcons,
  styleOptionDefaults,
  styleSizes,
  svgProps,
  thresholdOps,
  trendMinutes,
  valueAligns,
  valueFonts,
  valueFormats,
  valueSizes,
  variants,
  choiceKinds,
  extraWidgetKeys,
  idPattern,
  pluginPattern,
  tallKinds,
  widgetKeys,
} from "./layoutSchema.ts";
export { parseLayout } from "./layout/parse.ts";
import { tags } from "./tags.ts";
import { baseLayer, defaultStyle } from "./model.ts";
import type { Layout, PlainKind, Widget } from "./widgetTypes.ts";

function demo({
  kind,
  tag,
  layer,
  x,
  y,
  w,
  h,
}: {
  kind: PlainKind;
  tag: string;
  layer: string;
  x: number;
  y: number;
  w: number;
  h: number;
}): Widget {
  return {
    id: `${kind}-${tag}`,
    kind,
    tag,
    layer,
    x,
    y,
    w,
    h,
    label: tags.find((t) => t.id === tag)!.label,
    style: { ...defaultStyle },
  };
}

export const defaultLayout: Layout = {
  pages: [
    {
      id: "overview",
      name: "Overview",
      width: 1280,
      height: 800,
      scaling: "fit",
      useTemplate: true,
      layers: [
        { id: "process", name: "Process", tag: "", locked: false },
        { id: "controls", name: "Controls", tag: "", locked: false },
      ],
      widgets: [
        demo({ kind: "reading", tag: "level", layer: "process", x: 20, y: 20, w: 290, h: 110 }),
        demo({ kind: "reading", tag: "flow", layer: "process", x: 330, y: 20, w: 290, h: 110 }),
        demo({
          kind: "reading",
          tag: "temperature",
          layer: "process",
          x: 640,
          y: 20,
          w: 290,
          h: 110,
        }),
        demo({ kind: "reading", tag: "pressure", layer: "process", x: 950, y: 20, w: 310, h: 110 }),
        {
          id: "plant",
          kind: "diagram",
          tag: "",
          label: "Process diagram",
          layer: "process",
          x: 20,
          y: 150,
          w: 820,
          h: 410,
          style: { ...defaultStyle },
          items: [
            { id: "p101", type: "pump", tag: "pump", x: 16, y: 62 },
            { id: "tk101", type: "tank", tag: "level", x: 50, y: 42 },
            { id: "xv102", type: "valve", tag: "drain", x: 84, y: 62 },
          ],
          pipes: [
            { id: "feed", from: "p101", to: "tk101", tag: "pump" },
            { id: "out", from: "tk101", to: "xv102", tag: "drain" },
          ],
        },
        demo({ kind: "toggle", tag: "pump", layer: "controls", x: 860, y: 150, w: 400, h: 120 }),
        demo({ kind: "toggle", tag: "drain", layer: "controls", x: 860, y: 290, w: 400, h: 120 }),
        demo({
          kind: "setpoint",
          tag: "target",
          layer: "controls",
          x: 860,
          y: 430,
          w: 400,
          h: 130,
        }),
        {
          id: "trend-flow",
          kind: "trend",
          tag: "flow",
          label: "Inlet flow",
          layer: "process",
          x: 20,
          y: 580,
          w: 1240,
          h: 200,
          minutes: 5,
          style: { ...defaultStyle },
        },
      ],
    },
    {
      id: "transfer",
      name: "Water transfer",
      width: 1280,
      height: 800,
      scaling: "fit",
      useTemplate: true,
      layers: [{ ...baseLayer }],
      widgets: [
        demo({ kind: "bar", tag: "level", layer: "base", x: 20, y: 20, w: 400, h: 140 }),
        demo({ kind: "reading", tag: "flow", layer: "base", x: 440, y: 20, w: 260, h: 140 }),
        demo({ kind: "indicator", tag: "pump", layer: "base", x: 720, y: 20, w: 260, h: 140 }),
        demo({ kind: "toggle", tag: "pump", layer: "base", x: 20, y: 180, w: 260, h: 120 }),
        demo({ kind: "setpoint", tag: "speed", layer: "base", x: 300, y: 180, w: 400, h: 150 }),
        demo({ kind: "toggle", tag: "drain", layer: "base", x: 720, y: 180, w: 260, h: 120 }),
      ],
    },
  ],
  components: [],
  template: null,
};
