import { useMemo } from "react";
import { acceptsTag, isPluginWidget } from "@uptimehmi/model/screens.ts";
import { cardOf } from "@uptimehmi/model/widgetCards.ts";
import { translateWidget, useScreenText } from "../layout/translations.ts";
import { variantOf } from "../layout/variants.ts";
import { CustomWidget } from "../plugins/CustomWidget.tsx";
import type { Custom } from "../plugins/plugins.ts";
import { ActionButton } from "./ActionButton.tsx";
import { CardHead, BindingProblem } from "./CardHead.tsx";
import { CompactWidget } from "./CompactWidget.tsx";
import { DiagramView, type Diagram } from "./Diagram.tsx";
import { PackedFace } from "./PackedFace.tsx";
import { PageLink } from "./PageLink.tsx";
import { PipeFace } from "./PipeFace.tsx";
import { CameraFeed, RadialGauge } from "./RadialCamera.tsx";
import { SignalCard } from "./SignalCard.tsx";
import { SvgWidget } from "./SvgWidget.tsx";
import {
  ExtraWidgetView,
  isExtraWidget,
  isSignalWidget,
  SignalWidgetView,
} from "./extraWidgets.tsx";
import { InputWidgetView } from "./inputs/InputWidgetView.tsx";
import { isInputWidget } from "./inputs/inputKinds.ts";
import { expressionText } from "./instrumentFaces.tsx";
import type { InstrumentScope } from "./instrumentScope.ts";
import { drawnRenderer } from "./renderers.tsx";
import { ownsKind, SymbolWidget } from "./symbols.tsx";

/** Draws one widget of a screen with the component of its kind. */
export function Instrument({ scope }: { scope: InstrumentScope }) {
  const {
    widget: authored,
    tag,
    source,
    value,
    values,
    catalog,
    pages,
    current,
    alarms,
    write,
    ack,
    navigate,
    popup,
    feed,
    presets,
    apply,
  } = scope;
  const tr = useScreenText();
  const widget = useMemo(() => translateWidget(authored, tr), [authored, tr]);
  const { kind, label } = widget;
  if (widget.kind === "diagram")
    return (
      <>
        <CardHead widget={widget} />
        <DiagramView widget={widget as Diagram} values={values} catalog={catalog} />
      </>
    );
  if (widget.kind === "pipe") return <PipeFace widget={widget} values={values} />;
  if (widget.kind === "nav") {
    const dialog = widget.mode === "dialog";
    return (
      <PageLink
        label={label}
        target={pages.find((p) => p.id === widget.target)}
        dialog={dialog}
        active={!dialog && widget.target === current}
        open={dialog ? popup : navigate}
        variant={variantOf(widget)}
      />
    );
  }
  if (widget.kind === "separator") {
    return (
      <div
        className="sb-separator"
        role="separator"
        aria-orientation={widget.orientation}
        data-orientation={widget.orientation}
      />
    );
  }
  if (widget.kind === "svg") return <SvgWidget widget={widget} values={values} catalog={catalog} />;
  if (widget.kind === "camera") return <CameraFeed widget={widget} />;
  if (isPluginWidget(widget)) {
    return (
      <CustomWidget
        widget={widget as Custom}
        tag={tag}
        values={values}
        catalog={catalog}
        write={write}
      />
    );
  }
  if (widget.kind === "radial")
    return <RadialGauge widget={widget} tag={tag} source={source} value={value} />;
  if (cardOf(widget.kind)?.packed)
    return <PackedFace widget={widget} value={value} tag={tag} write={write} />;
  const drawn = drawnRenderer(widget.kind);
  if (drawn) {
    const card = cardOf(widget.kind);
    const needsTag = card && card.bind !== "none" && card.bind !== "optional";
    if (needsTag && (!tag || !acceptsTag(kind, tag))) return <BindingProblem widget={widget} />;
    return (
      <>
        <CardHead widget={widget} />
        {drawn({ widget, tag, value })}
      </>
    );
  }
  if (isExtraWidget(widget))
    return (
      <ExtraWidgetView
        widget={widget}
        values={values}
        catalog={catalog}
        alarms={alarms}
        ack={ack}
      />
    );
  if (widget.kind === "button" && widget.action !== "momentary") {
    return (
      <ActionButton
        widget={widget}
        tag={tag}
        value={value}
        pages={pages}
        current={current}
        write={write}
        navigate={navigate}
        popup={popup}
      />
    );
  }
  if (isInputWidget(widget)) {
    return (
      <InputWidgetView
        widget={widget}
        tag={tag}
        source={source}
        value={value}
        write={write}
        presets={presets}
        apply={apply}
      />
    );
  }
  const computed = expressionText(widget, values);
  if (kind === "label" && computed !== null) return <div className="sb-sym-text">{computed}</div>;
  if (kind !== "button" && variantOf(widget) !== "card") {
    return (
      <CompactWidget
        widget={widget}
        tag={tag}
        source={source}
        value={value}
        write={write}
        computed={computed}
      />
    );
  }
  if (ownsKind(kind)) return <SymbolWidget widget={widget} tag={tag} value={value} write={write} />;
  if (!tag || !acceptsTag(kind, tag)) return <BindingProblem widget={widget} />;
  if (isSignalWidget(widget))
    return <SignalWidgetView widget={widget} tag={tag} value={value} write={write} />;

  return (
    <SignalCard
      widget={widget}
      tag={tag}
      source={source}
      value={value}
      write={write}
      feed={feed}
      computed={computed}
    />
  );
}
