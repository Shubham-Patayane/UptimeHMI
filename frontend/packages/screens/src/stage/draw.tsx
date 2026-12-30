import type { CSSProperties, ReactNode } from "react";
import { AppWindow } from "lucide-react";
import { applyBinds } from "@uptimehmi/model/binds.ts";
import type { Source } from "@uptimehmi/model/opc.ts";
import type { Role } from "@uptimehmi/model/protocol.ts";
import type { Alarm } from "@uptimehmi/model/records.ts";
import { isPluginWidget, type Layout, type Page, type Widget } from "@uptimehmi/model/screens.ts";
import { tags, type Tag, type Value, type Values } from "@uptimehmi/model/tags.ts";
import { Canvas, ComponentView } from "./Canvas.tsx";
import { accessLock, guardWrite, withRange, type Confirm } from "../layout/behavior.ts";
import { withDecimals, withFormat } from "../layout/format.ts";
import { Instrument } from "../widgets/Instrument.tsx";
import type { Apply, InstrumentScope, Write } from "../widgets/instrumentScope.ts";
import type { Ack } from "../widgets/extraWidgets.tsx";
import { evaluateThresholds } from "../layout/thresholds.ts";
import type { TrendFeed } from "../layout/trend.ts";
import { useScreenText } from "../layout/translations.ts";
import { readableOn } from "../layout/variants.ts";
import { ClickArea } from "./ClickArea.tsx";
import { WidgetGuard } from "./WidgetGuard.tsx";

export type RenderScope = { layout: Layout; current: string; params?: Tag[] };

export type ScreenContext = RenderScope & {
  write?: Write;
  ack?: Ack;
  navigate?: (id: string) => void;
  popup?: (id: string) => void;
  /** Opens the history of a tag. */
  trend?: (tag: string) => void;
  confirm?: Confirm;
  trail: readonly string[];
};

export type ScreenEnv = TrendFeed & {
  layout: Layout;
  source: Source;
  values: Values;
  plcLock: string;
  presets: readonly string[];
  alarms: Alarm[];
  role?: Role;
  onApply?: Apply;
};

function EmbeddedPage({
  label: source,
  page,
  values,
  render,
}: {
  label: string;
  page?: Page;
  values: Values;
  render: (widget: Widget) => ReactNode;
}) {
  const label = useScreenText()(source);
  return (
    <>
      <div className="sb-card-head" title={label}>
        <AppWindow size={17} />
        <span>{label || "Untitled"}</span>
      </div>
      {page ? (
        <div className="sb-embed">
          <Canvas page={{ ...page, scaling: "fit-width" }} values={values} render={render} />
        </div>
      ) : (
        <div className="sb-embed-empty">Select a page to embed</div>
      )}
    </>
  );
}

export function renderScreenWidget(widget: Widget, ctx: ScreenContext, env: ScreenEnv): ReactNode {
  const bound = applyBinds(widget, env.values, env.role);
  return (
    <WidgetGuard key={bound.id} id={bound.id} label={bound.label}>
      <ClickArea widget={bound} pages={ctx.layout.pages} open={ctx} />
      {drawScreenWidget(bound, ctx, env)}
    </WidgetGuard>
  );
}

function drawScreenWidget(widget: Widget, ctx: ScreenContext, env: ScreenEnv): ReactNode {
  const catalog = [...tags, ...env.source.tags];
  if (widget.kind === "embed") {
    const target = ctx.layout.pages.find(
      (page) => page.id === widget.target && !ctx.trail.includes(page.id),
    );
    return (
      <EmbeddedPage
        key={widget.id}
        label={widget.label}
        page={target}
        values={env.values}
        render={(inner) =>
          renderScreenWidget(
            inner,
            { ...ctx, params: undefined, trail: [...ctx.trail, widget.target] },
            env,
          )
        }
      />
    );
  }
  if (widget.kind === "component") {
    const key = `component:${widget.component}`;
    const component = ctx.layout.components.find((item) => item.id === widget.component);
    if (!component || ctx.trail.includes(key))
      return <div className="sb-face danger">Component unavailable</div>;
    return (
      <ComponentView
        key={widget.id}
        component={component}
        bindings={widget.bindings}
        box={widget}
        values={env.values}
        render={(inner) => renderScreenWidget(inner, { ...ctx, trail: [...ctx.trail, key] }, env)}
      />
    );
  }
  const scoped = ctx.params ? [...catalog, ...ctx.params] : catalog;
  const found = scoped.find((tag) => tag.id === widget.tag);
  const tag =
    found &&
    withFormat(
      withDecimals(withRange(found, widget), widget.style?.decimals),
      widget.style?.format,
    );
  const denied = ctx.write ? accessLock(widget, env.role) : "";
  const locked = !!env.plcLock && !!ctx.write && !!tag && "node" in tag;
  const send =
    denied || !ctx.write
      ? undefined
      : guardWrite(ctx.write, {
          widget,
          tags: tag ? [tag, ...scoped] : scoped,
          confirm: ctx.confirm,
        });
  const guarded =
    locked || !send
      ? undefined
      : !isPluginWidget(widget) || !env.plcLock
        ? send
        : (id: string, value: Value) =>
            scoped.some((item) => item.id === id && "node" in item)
              ? Promise.reject(new Error(env.plcLock))
              : send(id, value);
  const scope: InstrumentScope = {
    widget,
    value: env.values[widget.tag],
    values: env.values,
    catalog: scoped,
    pages: ctx.layout.pages,
    current: ctx.current,
    tag,
    source: env.source,
    feed: env,
    alarms: env.alarms,
    write: guarded,
    ack: ctx.ack,
    navigate: ctx.navigate,
    popup: ctx.popup,
    presets: env.presets,
    apply: send && env.onApply,
  };
  const instrument = <Instrument key={widget.id} scope={scope} />;
  const hit = evaluateThresholds(widget.style?.thresholds, env.values[widget.tag]);
  const look = [
    "sb-threshold-hit",
    hit?.blink && "sb-threshold-blink",
    hit?.fill && "sb-threshold-fill",
  ]
    .filter(Boolean)
    .join(" ");
  const tint = hit?.fill
    ? { "--fill-color": hit.color, "--fill-text": readableOn(hit.color) }
    : { "--item-accent": hit?.color, "--status-on": hit?.color };
  const styled = hit ? (
    <div key={widget.id} className={look} style={tint as CSSProperties}>
      {instrument}
    </div>
  ) : (
    instrument
  );
  const reason = locked ? env.plcLock : denied;
  return reason ? (
    <div key={widget.id} className="sb-plc-lock" title={reason}>
      {styled}
    </div>
  ) : (
    styled
  );
}
