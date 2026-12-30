import { isPluginWidget, taglessKinds, type Widget } from "@uptimehmi/model/screens.ts";
import { bindableKeys, cardOf } from "@uptimehmi/model/widgetCards.ts";
import { BindControls } from "@uptimehmi/screens/BindControls.tsx";
import { expressionKind } from "@uptimehmi/screens/layout/variants.ts";
import { CustomInspector } from "@uptimehmi/screens/plugins/CustomInspector.tsx";
import type { Custom } from "@uptimehmi/screens/plugins/plugins.ts";
import { BarChartInspector } from "@uptimehmi/screens/widgets/extraWidgets.tsx";
import { InputInspector } from "@uptimehmi/screens/widgets/inputs/InputInspector.tsx";
import { CameraInspector } from "@uptimehmi/screens/widgets/RadialCamera.tsx";
import { SvgInspector } from "@uptimehmi/screens/widgets/SvgWidget.tsx";
import { CardPanel } from "./CardPanel.tsx";
import { ComponentBindings } from "./ComponentBindings.tsx";
import { DiagramEditor } from "./DiagramEditor.tsx";
import { ExpressionField } from "./ExpressionField.tsx";
import { ImageFields } from "./ImageFields.tsx";
import { InspectorSection } from "./InspectorSection.tsx";
import { PipeFields } from "./PipeFields.tsx";
import type { InspectorScope } from "./scope.ts";
import { TableFields } from "./TableFields.tsx";
import { TagBinding } from "./TagBinding.tsx";
import { ValueMapField } from "./ValueMapField.tsx";

type Props = { widget: Widget; scope: InspectorScope };

/** Fields only some widget types have. A new widget type usually needs just its card (CardPanel). */
function KindFields({ widget, scope }: Props) {
  const { catalog, params, source, updateWidget } = scope;
  switch (widget.kind) {
    case "component":
      return (
        <ComponentBindings
          widget={widget}
          definition={scope.definition}
          catalog={catalog}
          published={scope.published}
          params={params}
          prefix={scope.prefix}
          setPrefix={scope.setPrefix}
          onEdit={(id) => scope.openScope(`component:${id}`)}
          onChange={updateWidget}
        />
      );
    case "pipe":
      return <PipeFields widget={widget} source={source} params={params} onChange={updateWidget} />;
    case "nav":
      return (
        <small>
          {widget.mode === "dialog"
            ? "Operators open this page in a pop-up over the current screen."
            : "Operators open this page with one click."}
        </small>
      );
    case "embed":
      return <small>Shows another page live inside this box.</small>;
    case "image":
      return (
        <ImageFields
          widget={widget}
          onUpload={scope.uploadImage}
          error={scope.uploadError}
          onChange={updateWidget}
        />
      );
    case "alarmlist":
      return <small>Lists the project's active alarms with Ack and Ack all.</small>;
    case "table":
      return <TableFields widget={widget} catalog={catalog} onChange={updateWidget} />;
    case "barchart":
      return <BarChartInspector widget={widget} catalog={catalog} onChange={updateWidget} />;
    default:
      return null;
  }
}

/** What a widget shows: its own options, its tag, and values taken from other tags. */
export function WidgetProperties({ widget, scope }: Props) {
  const { catalog, pages, page, binding, updateWidget } = scope;
  const card = cardOf(widget.kind);
  return (
    <InspectorSection title="Tag and options">
      <KindFields widget={widget} scope={scope} />
      {card && (
        <CardPanel
          widget={widget}
          pages={widget.kind === "embed" ? pages.filter((p) => p !== page) : pages}
          onChange={updateWidget}
        />
      )}
      {widget.kind === "svg" && (
        <SvgInspector widget={widget} catalog={catalog} onChange={updateWidget} />
      )}
      {widget.kind === "camera" && <CameraInspector widget={widget} onChange={updateWidget} />}
      {isPluginWidget(widget) && (
        <CustomInspector
          widget={widget as Custom}
          catalog={catalog}
          bounds={scope.surface}
          onChange={(next) => updateWidget(next as Widget)}
        />
      )}
      {widget.kind !== "pipe" &&
        !isPluginWidget(widget) &&
        !taglessKinds.includes(widget.kind) &&
        !scope.pageButton && (
          <TagBinding
            widget={widget}
            binding={binding}
            catalog={catalog}
            params={scope.params}
            source={scope.source}
            onChange={updateWidget}
          />
        )}
      {widget.kind !== "pipe" && (
        <BindControls
          widget={widget}
          keys={bindableKeys(widget.kind)}
          titleOf={(key) =>
            key === "label"
              ? "Label"
              : (card?.fields.find((field) => field.key === key)?.title ?? key)
          }
          catalog={catalog}
          onChange={(next) => updateWidget(next as Widget)}
        />
      )}
      <InputInspector widget={widget} tag={binding} onChange={updateWidget} />
      {widget.kind === "reading" && <ValueMapField widget={widget} onChange={updateWidget} />}
      {expressionKind(widget) && <ExpressionField widget={widget} onChange={updateWidget} />}
      {widget.kind === "diagram" && (
        <DiagramEditor widget={widget} catalog={catalog} onChange={(next) => updateWidget(next)} />
      )}
      {widget.kind === "trend" && <small>Live reading · Gaps indicate missing history.</small>}
    </InspectorSection>
  );
}
