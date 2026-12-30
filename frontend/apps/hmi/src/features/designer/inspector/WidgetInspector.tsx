import { mayWrite, takesClick } from "@uptimehmi/model/behavior.ts";
import { paramPrefix, type Widget } from "@uptimehmi/model/screens.ts";
import { AccessSection } from "./AccessSection.tsx";
import { ActionsSection } from "./ActionsSection.tsx";
import { AlarmsSection } from "./AlarmsSection.tsx";
import { AppearanceSection } from "./AppearanceSection.tsx";
import { LiveDataSection } from "./LiveDataSection.tsx";
import { NotesSection } from "./NotesSection.tsx";
import type { InspectorScope } from "./scope.ts";
import { VisibilitySection } from "./VisibilitySection.tsx";
import { WidgetIdentity } from "./WidgetIdentity.tsx";
import { WidgetLayout } from "./WidgetLayout.tsx";
import { WidgetProperties } from "./WidgetProperties.tsx";

/** Properties of one selected widget. A section that does not fit the widget is left out. */
export function WidgetInspector({ widget, scope }: { widget: Widget; scope: InspectorScope }) {
  const { binding, updateWidget, editing, reflowPage, live, alarmRules, pageButton } = scope;
  const responsive = editing === "template" || (editing === "page" && reflowPage);
  // A parameter of a component has no value of its own; each instance brings the tag.
  const tag = binding?.id.startsWith(paramPrefix) ? undefined : binding;
  const writes = mayWrite(widget.kind) && !pageButton && (widget.kind === "recipe" || !!binding);
  return (
    <>
      <WidgetIdentity widget={widget} binding={binding} onChange={updateWidget} />
      <WidgetProperties widget={widget} scope={scope} />
      {tag && <LiveDataSection tag={tag} live={live} />}
      <AppearanceSection
        widget={widget}
        surface={scope.surface}
        onChange={updateWidget}
        responsive={responsive}
      />
      <WidgetLayout widget={widget} scope={scope} />
      <VisibilitySection
        widget={widget}
        catalog={scope.catalog}
        params={scope.params}
        source={scope.source}
        responsive={responsive}
        onChange={updateWidget}
      />
      {takesClick(widget.kind) && (
        <ActionsSection
          widget={widget}
          pages={scope.pages}
          numeric={binding?.type === "number"}
          onChange={updateWidget}
        />
      )}
      {writes && <AccessSection widget={widget} tag={binding} onChange={updateWidget} />}
      {tag && <AlarmsSection key={tag.id} tag={tag} rules={alarmRules} live={live} />}
      <NotesSection widget={widget} onChange={updateWidget} />
    </>
  );
}
