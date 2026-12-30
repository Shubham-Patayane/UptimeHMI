import type { WidgetBehavior } from "@uptimehmi/model/behavior.ts";
import type { Widget } from "@uptimehmi/model/screens.ts";

/** The widget with its behavior changed. Parts that are not used leave it, as a save does. */
export function withBehavior(widget: Widget, patch: Partial<WidgetBehavior>): Widget {
  const { behavior, ...plain } = widget;
  const used = Object.entries({ ...behavior, ...patch }).filter(
    ([, value]) => value !== undefined && value !== false && value !== "",
  );
  return (used.length ? { ...plain, behavior: Object.fromEntries(used) } : plain) as Widget;
}
