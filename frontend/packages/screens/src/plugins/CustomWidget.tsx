import { findWidget, readProps, readSlots } from "@uptimehmi/widget-sdk";
import { FramedWidget } from "./FramedWidget.tsx";
import { usePlugins, type CustomWidgetProps } from "./plugins.ts";

/** A widget built with the SDK is drawn as React; one installed on the station runs in a sandboxed frame. */
export function CustomWidget(props: CustomWidgetProps) {
  // Asking for the list redraws this widget once the packs have loaded.
  usePlugins();
  const native = findWidget(props.widget.plugin);
  if (!native) return <FramedWidget {...props} />;
  const { widget, tag, values, catalog, write } = props;
  return (
    <native.Face
      label={widget.label}
      tag={tag}
      value={tag && values[tag.id]}
      values={values}
      props={readProps(native.fields, widget.props)}
      slots={readSlots(native.slots ?? {}, widget.binds, catalog, values, write)}
      write={write}
    />
  );
}
