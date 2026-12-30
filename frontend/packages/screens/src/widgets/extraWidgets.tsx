import { ImageOff } from "lucide-react";
import type { Alarm } from "@uptimehmi/model/records.ts";
import type { Widget } from "@uptimehmi/model/screens.ts";
import type { Tag, Values } from "@uptimehmi/model/tags.ts";
import { widgetIcon } from "./registry.ts";
import { LiveClock } from "./extras/clock.tsx";
import { AlarmList, type Ack } from "./extras/alarmList.tsx";
import { TagTable } from "./extras/table.tsx";
import { BarChart } from "./extras/barchart.tsx";

export type ExtraWidget = Extract<
  Widget,
  { kind: "image" | "clock" | "alarmlist" | "table" | "barchart" }
>;

export const isExtraWidget = (widget: Widget): widget is ExtraWidget =>
  widget.kind === "image" ||
  widget.kind === "clock" ||
  widget.kind === "alarmlist" ||
  widget.kind === "table" ||
  widget.kind === "barchart";

export type SignalWidget = Widget & { kind: "led" | "slider" | "progress" };

export const isSignalWidget = (widget: Widget): widget is SignalWidget =>
  widget.kind === "led" || widget.kind === "slider" || widget.kind === "progress";

export type { Ack };
export { BarChartInspector } from "./extras/barchart.tsx";
export { percentOf, useSlider, SignalWidgetView } from "./extras/signals.tsx";

export function ExtraWidgetView({
  widget,
  values,
  catalog,
  alarms,
  ack,
}: {
  widget: ExtraWidget;
  values: Values;
  catalog: Tag[];
  alarms: Alarm[];
  ack?: Ack;
}) {
  if (widget.kind === "image") {
    return widget.src ? (
      <img
        className="sb-image"
        src={widget.src}
        alt={widget.label}
        data-fit={widget.fit}
        draggable={false}
      />
    ) : (
      <div className="sb-image-empty">
        <ImageOff size={28} aria-hidden="true" />
        <span>{widget.label}</span>
        <small>No image selected</small>
      </div>
    );
  }
  const Icon = widgetIcon(widget);
  return (
    <>
      <div className="sb-card-head" title={widget.label}>
        <Icon size={17} />
        <span>{widget.label || "Untitled"}</span>
      </div>
      {widget.kind === "clock" ? (
        <LiveClock format={widget.format} />
      ) : widget.kind === "alarmlist" ? (
        <AlarmList maxRows={widget.maxRows} alarms={alarms} ack={ack} />
      ) : widget.kind === "barchart" ? (
        <BarChart widget={widget} values={values} catalog={catalog} />
      ) : (
        <TagTable columns={widget.columns} values={values} catalog={catalog} />
      )}
    </>
  );
}
