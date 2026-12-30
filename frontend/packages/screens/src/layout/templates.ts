import {
  baseLayer,
  defaultStyle,
  limits,
  type Page,
  type Template,
  type Widget,
} from "@uptimehmi/model/screens.ts";
import type { Box } from "./boxes.ts";
import { reshape } from "./design.ts";

type NavTarget = { id: string; title: string };
type Size = { width: number; height: number };

const headerHeight = 60;
const margin = 20;
const navWidth = 140;
const navGap = 10;

function clip(text: string, max: number) {
  return Array.from(text.trim()).slice(0, max).join("").trimEnd();
}

// A header bar with the title and as many right-aligned page links as fit, plus a footer rule and clock.
function headerFooter(
  { width, height }: Size,
  title: string,
  navTargets: NavTarget[],
  layer: string,
  freshId: (base: string) => string,
): Widget[] {
  const common = { tag: "", layer, style: { ...defaultStyle } };
  const titleWidth = Math.min(360, width - 2 * margin);
  const navRoom = width - margin - (margin + titleWidth + margin);
  const navFit = Math.max(0, Math.floor((navRoom + navGap) / (navWidth + navGap)));
  const navs = navTargets.slice(0, navFit);
  const navStart = width - margin - navs.length * navWidth - Math.max(0, navs.length - 1) * navGap;
  return [
    {
      ...common,
      id: freshId("header"),
      kind: "rect",
      label: "Header",
      x: 0,
      y: 0,
      w: width,
      h: headerHeight,
    },
    {
      ...common,
      id: freshId("header-title"),
      kind: "label",
      label: title,
      x: margin,
      y: 10,
      w: titleWidth,
      h: 40,
    },
    ...navs.map((target, i): Widget => ({
      ...common,
      id: freshId("header-nav"),
      kind: "nav",
      label: clip(target.title, limits.label) || "Page",
      target: target.id,
      mode: "page",
      x: navStart + i * (navWidth + navGap),
      y: 10,
      w: navWidth,
      h: 40,
    })),
    {
      ...common,
      id: freshId("footer"),
      kind: "separator",
      label: "Footer",
      orientation: "horizontal",
      x: margin,
      y: height - 60,
      w: width - 2 * margin,
      h: 20,
    },
    {
      ...common,
      id: freshId("footer-clock"),
      kind: "clock",
      label: "Clock",
      format: "24h",
      x: width - 200,
      y: height - 40,
      w: 180,
      h: 36,
    },
  ];
}

function idMaker() {
  const taken = new Set<string>();
  return (base: string) => {
    let id = base;
    for (let n = 2; taken.has(id); n++) id = `${base}-${n}`;
    taken.add(id);
    return id;
  };
}

// A shared template sized to the smallest page, so every page can show it, linking to the first pages.
export function templateFromPreset(pages: readonly Page[], title: string): Template {
  const size = {
    width: Math.min(...pages.map((p) => p.width)),
    height: Math.min(...pages.map((p) => p.height)),
  };
  const label = clip(title, limits.label) || "Plant";
  const navs = pages.map((p) => ({ id: p.id, title: p.name }));
  const widgets = headerFooter(size, label, navs, baseLayer.id, idMaker());
  return { ...size, layers: [{ ...baseLayer }], widgets };
}

// Template rule, per axis: a widget crossing the template's center line stretches and keeps both margins;
// one whose center lies past the center line keeps its distance to the far (right or bottom) edge;
// the rest keep their distance to the near (left or top) edge. Pages are never smaller than the template.
export function anchorBox(box: Box, from: Size, to: Size): Box {
  const axis = (pos: number, len: number, src: number, dst: number): [number, number] => {
    const end = src - pos - len;
    if (pos < src / 2 && pos + len > src / 2)
      return [pos, Math.max(limits.minSize, dst - pos - end)];
    if (pos + len / 2 >= src / 2) return [Math.max(0, dst - end - len), len];
    return [pos, len];
  };
  const [x, w] = axis(box.x, box.w, from.width, to.width);
  const [y, h] = axis(box.y, box.h, from.height, to.height);
  return { x, y, w, h };
}

export function anchorTemplate(template: Template, page: Size): Widget[] {
  return template.widgets.map((w) => reshape(w, anchorBox(w, template, page)));
}
