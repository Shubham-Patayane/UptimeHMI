import {
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
  type RefObject,
} from "react";
import {
  defaultStyle,
  type Component,
  type Kind,
  type Layer,
  type Page,
  type Scaling,
  type ScreenTheme,
  type Template,
  type Widget,
  type WidgetStyle,
} from "@uptimehmi/model/screens.ts";
import type { Values } from "@uptimehmi/model/tags.ts";
import { showsWidget } from "../layout/behavior.ts";
import { onPage } from "../layout/boxes.ts";
import { bindComponent } from "../layout/components.ts";
import { flowPad, reflow, reflowColumns, reflowDevice, type FlowItem } from "../layout/reflow.ts";
import { anchorTemplate } from "../layout/templates.ts";
import { darkTheme, optionVars, themeVars, variantVars } from "../layout/variants.ts";

type Size = { width: number; height: number };

export function useSize(ref: RefObject<HTMLElement | null>): Size {
  const [size, setSize] = useState<Size>({ width: 0, height: 0 });
  useLayoutEffect(() => {
    const observer = new ResizeObserver(([entry]) => {
      const width = Math.floor(entry.contentRect.width);
      const height = Math.floor(entry.contentRect.height);
      setSize((prev) =>
        prev.width === width && prev.height === height ? prev : { width, height },
      );
    });
    observer.observe(ref.current!);
    return () => observer.disconnect();
  }, [ref]);
  return size;
}

// Kept free under a fitted stage.
const below = 24;

// Distance from the top of the document and the height left under it, so a stage can claim the rest of the viewport.
function useSpace(ref: RefObject<HTMLElement | null>, active: boolean) {
  const [space, setSpace] = useState({ top: 0, height: 0 });
  useLayoutEffect(() => {
    if (!active) return;
    const measure = () => {
      const top = Math.round(ref.current!.getBoundingClientRect().top + window.scrollY);
      const height = window.innerHeight - top - below;
      setSpace((prev) => (prev.top === top && prev.height === height ? prev : { top, height }));
    };
    measure();
    window.addEventListener("resize", measure);
    // An alarm banner or a hidden bar moves the stage without resizing the window.
    const observer = new ResizeObserver(measure);
    observer.observe(document.body);
    observer.observe(ref.current!);
    return () => {
      window.removeEventListener("resize", measure);
      observer.disconnect();
    };
  }, [ref, active]);
  return space;
}

// A reflow page also fits the height of a wide screen, unless it was drawn much taller than the screen: then it scrolls.
const smallestFit = 2 / 3;

export function pageScale(scaling: Scaling, page: Size, room: Size) {
  if (scaling === "fixed" || !room.width) return 1;
  const wide = room.width / page.width;
  const tall = room.height > 0 ? room.height / page.height : wide;
  if (scaling === "fit") return Math.min(2, wide, tall);
  if (scaling === "reflow" && tall >= wide * smallestFit) return Math.min(2, wide, tall);
  return Math.min(2, wide);
}

export const showsLayer = (layer: Layer, values: Values) =>
  !layer.tag || values[layer.tag] === true;

// Layers paint in list order; inside a layer, later widgets paint on top.
export function stacked(
  page: Pick<Page, "layers" | "widgets">,
  visible: (layer: Layer) => boolean,
): Widget[] {
  return page.layers
    .filter(visible)
    .flatMap((layer) => page.widgets.filter((w) => w.layer === layer.id));
}

// What an operator gets: widgets that the designer parked beside the page are left out.
// Without values, everything on the visible layers is shown.
const shownOn = (
  page: Pick<Page, "layers" | "widgets" | "width" | "height">,
  visible: (layer: Layer) => boolean,
  values?: Values,
) =>
  stacked(page, visible).filter(
    (widget) => onPage(page, widget) && (!values || showsWidget(widget, values)),
  );

// Appearance travels as CSS custom properties; screens.css falls back to theme colors when one is unset.
export function itemStyle(widget: { kind?: Kind; style?: WidgetStyle }): CSSProperties {
  const style = widget.style;
  if (!style) return {};
  const vars: Record<string, string> = widget.kind ? variantVars({ kind: widget.kind, style }) : {};
  // The default radius follows the project theme's, which screens.css applies.
  if (style.radius !== defaultStyle.radius) vars["--item-radius"] = `${style.radius}px`;
  if (style.fill) vars["--item-fill"] = style.fill;
  if (style.fill === "transparent") vars["--item-shadow"] = "none";
  if (style.stroke) vars["--item-stroke"] = style.stroke;
  if (style.text) vars["--text"] = style.text;
  if (style.hideHeader) vars["--item-head"] = "none";
  return { ...vars, ...optionVars(style) } as CSSProperties;
}

export const placement = (box: {
  x: number;
  y: number;
  w: number;
  h: number;
  kind?: Kind;
  style?: WidgetStyle;
}): CSSProperties => ({ left: box.x, top: box.y, width: box.w, height: box.h, ...itemStyle(box) });

/** One widget at its place, measured from the corner of the page or drawing it is on. */
function Item({
  widget,
  from = { x: 0, y: 0 },
  render,
}: {
  widget: Widget;
  from?: { x: number; y: number };
  render: (widget: Widget) => ReactNode;
}) {
  return (
    <div
      className="sb-card sb-item"
      data-kind={widget.kind}
      style={placement({ ...widget, x: widget.x - from.x, y: widget.y - from.y })}
    >
      {render(widget)}
    </div>
  );
}

/** Draws its children at the size they were designed at, scaled as one picture. */
function Scaled({
  width,
  height,
  scale,
  children,
}: {
  width: number;
  height: number;
  scale: number;
  children: ReactNode;
}) {
  return (
    <div className="sb-stage-frame" style={{ width: width * scale, height: height * scale }}>
      <div className="sb-surface" style={{ width, height, transform: `scale(${scale})` }}>
        {children}
      </div>
    </div>
  );
}

function Items({
  body,
  values,
  render,
}: {
  body: Pick<Page, "layers" | "widgets" | "width" | "height">;
  /** Left out in the designer, which shows what operators may not see at the moment. */
  values?: Values;
  render: (widget: Widget) => ReactNode;
}) {
  const visible = (layer: Layer) => !values || showsLayer(layer, values);
  return shownOn(body, visible, values).map((widget) => (
    <Item key={widget.id} widget={widget} render={render} />
  ));
}

// Template chrome anchored to this page's size; it paints beneath the page's own widgets.
export function TemplateLayer({
  template,
  page,
  values,
  render,
  allLayers = false,
}: {
  template: Template;
  page: Size;
  values: Values;
  render: (widget: Widget) => ReactNode;
  allLayers?: boolean;
}) {
  const { width, height } = page;
  const body = { width, height, layers: template.layers, widgets: anchorTemplate(template, page) };
  return (
    <div className="sb-template">
      <Items body={body} values={allLayers ? undefined : values} render={render} />
    </div>
  );
}

// An instance draws its component at the component's own size, scaled uniformly to fit the instance box.
export function ComponentView({
  component,
  bindings,
  box,
  values,
  render,
}: {
  component: Component;
  bindings: Record<string, string>;
  box: { w: number; h: number };
  values: Values;
  render: (widget: Widget) => ReactNode;
}) {
  const { width, height } = component;
  const body = { ...bindComponent(component, bindings), width, height };
  const scale = Math.min(box.w / component.width, box.h / component.height);
  return (
    <div className="sb-instance">
      <Scaled width={width} height={height} scale={scale}>
        <Items body={body} values={values} render={render} />
      </Scaled>
    </div>
  );
}

// A restacked page: each widget renders at its cell's size, and a frame group lays its widgets out inside itself.
function Flow({ items, render }: { items: FlowItem[]; render: (widget: Widget) => ReactNode }) {
  return items.map(({ widget, cols, width, height, children, drawing }) =>
    drawing ? (
      <div
        key={widget.id}
        className="sb-flow-drawing"
        style={{ gridColumn: `span ${cols}`, height }}
      >
        <Scaled width={widget.w} height={widget.h} scale={Math.min(1, width / widget.w)}>
          {drawing.map((part) => (
            <Item key={part.id} widget={part} from={widget} render={render} />
          ))}
        </Scaled>
      </div>
    ) : children ? (
      <div
        key={widget.id}
        className="sb-card sb-item sb-flow-group"
        data-kind={widget.kind}
        style={{ ...itemStyle(widget), gridColumn: `span ${cols}` }}
      >
        {render(widget)}
        <div className="sb-flow-grid">
          <Flow items={children} render={render} />
        </div>
      </div>
    ) : (
      <div
        key={widget.id}
        className="sb-card sb-item"
        data-kind={widget.kind}
        style={{ ...itemStyle(widget), gridColumn: `span ${cols}`, minHeight: height }}
        data-small={cols === 1}
      >
        {render({ ...widget, w: width, h: height })}
      </div>
    ),
  );
}

export function Canvas({
  page,
  values,
  render,
  template = null,
  theme,
}: {
  page: Page;
  values: Values;
  render: (widget: Widget) => ReactNode;
  template?: Template | null;
  theme?: ScreenTheme;
}) {
  const host = useRef<HTMLDivElement>(null);
  const scaling = page.scaling ?? "fit-width";
  const room = useSize(host);
  const space = useSpace(host, scaling === "fit" || scaling === "reflow");
  const scale = pageScale(
    scaling,
    page,
    scaling === "reflow" ? { width: room.width, height: space.height } : room,
  );
  const height =
    scaling === "fit" ? { height: `max(240px, calc(100dvh - ${space.top + below}px))` } : undefined;
  const device = scaling === "reflow" ? reflowDevice(room.width, page.width) : null;
  const emptyNote = !page.widgets.some((w) => onPage(page, w)) && !template?.widgets.length && (
    <div className="sb-empty">No widgets on this page.</div>
  );
  if (device) {
    const visible = (layer: Layer) => showsLayer(layer, values);
    const chrome = template
      ? shownOn(
          { ...page, layers: template.layers, widgets: anchorTemplate(template, page) },
          visible,
          values,
        )
      : [];
    const header = chrome.filter((w) => w.y + w.h / 2 < page.height / 2);
    const flow = (widgets: Widget[]) =>
      reflow(widgets, device, page.width, room.width - 2 * flowPad);
    return (
      <div ref={host} className="sb-stage" data-scaling={scaling}>
        <div
          className="sb-stage-frame sb-flow"
          data-device={device}
          data-scheme={darkTheme(theme) ? "dark" : undefined}
          style={{ ...themeVars(theme), "--flow-cols": reflowColumns[device] } as CSSProperties}
        >
          <Flow items={flow(header)} render={render} />
          <Flow items={flow(shownOn(page, visible, values))} render={render} />
          <Flow items={flow(chrome.filter((w) => !header.includes(w)))} render={render} />
        </div>
        {emptyNote}
      </div>
    );
  }
  return (
    <div ref={host} className="sb-stage" data-scaling={scaling} style={height}>
      <div
        className="sb-stage-frame"
        data-scheme={darkTheme(theme) ? "dark" : undefined}
        style={{ width: page.width * scale, height: page.height * scale, ...themeVars(theme) }}
      >
        <div
          className="sb-surface"
          style={{ width: page.width, height: page.height, transform: `scale(${scale})` }}
        >
          {template && (
            <TemplateLayer template={template} page={page} values={values} render={render} />
          )}
          <Items body={page} values={values} render={render} />
        </div>
      </div>
      {emptyNote}
    </div>
  );
}
