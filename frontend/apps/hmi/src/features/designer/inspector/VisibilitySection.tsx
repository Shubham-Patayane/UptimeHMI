import type { Source } from "@uptimehmi/model/opc.ts";
import { defaultStyle, reflowDevices, type Widget } from "@uptimehmi/model/screens.ts";
import type { Tag } from "@uptimehmi/model/tags.ts";
import { TagOptions } from "@uptimehmi/screens/TagOptions.tsx";
import { withBehavior } from "../widgetBehavior.ts";
import { Segments } from "./AppearanceRow.tsx";
import { InspectorRow } from "./InspectorRow.tsx";
import { InspectorSection } from "./InspectorSection.tsx";
import { ParamOptions } from "./ParamOptions.tsx";
import type { UpdateWidget } from "./scope.ts";

type Props = {
  widget: Widget;
  catalog: Tag[];
  params: Tag[];
  source: Source;
  /** The page restacks on tablets and phones. */
  responsive: boolean;
  onChange: UpdateWidget;
};

const choices = [
  { name: "Always", on: undefined },
  { name: "While on", on: true },
  { name: "While off", on: false },
];

/** When operators see the widget, and on which screens. */
export function VisibilitySection(props: Props) {
  const { widget, catalog, params, source, responsive, onChange } = props;
  const rule = widget.behavior?.showWhile;
  const first = catalog.find((tag) => tag.type === "boolean");
  const style = widget.style ?? defaultStyle;
  const show = (showWhile: typeof rule) => onChange(withBehavior(widget, { showWhile }));
  return (
    <InspectorSection title="Show or hide">
      <InspectorRow name="Show">
        <Segments label="When the widget shows">
          {choices.map(({ name, on }) => (
            <button
              key={name}
              type="button"
              aria-pressed={rule?.on === on}
              disabled={on !== undefined && !first}
              onClick={() =>
                show(on === undefined || !first ? undefined : { tag: rule?.tag ?? first.id, on })
              }
            >
              {name}
            </button>
          ))}
        </Segments>
      </InspectorRow>
      {rule && (
        <label>
          Tag
          <select value={rule.tag} onChange={(e) => show({ ...rule, tag: e.target.value })}>
            {!catalog.some((tag) => tag.id === rule.tag) && (
              <option disabled value={rule.tag}>
                Tag unavailable
              </option>
            )}
            <ParamOptions params={params} accept={(tag) => tag.type === "boolean"} />
            <TagOptions source={source} kind="indicator" />
          </select>
        </label>
      )}
      {rule && (
        <small>The designer always shows it. Operators do not while there is no signal.</small>
      )}
      {responsive &&
        reflowDevices.map((device) => (
          <label
            key={device}
            className="sb-check"
            title={`Leave this widget out when the page restacks on a ${device}`}
          >
            <input
              type="checkbox"
              checked={!!style.hideOn?.includes(device)}
              onChange={(e) => {
                const hideOn = reflowDevices.filter((item) =>
                  item === device ? e.target.checked : style.hideOn?.includes(item),
                );
                const { hideOn: _, ...rest } = style;
                onChange({ ...widget, style: hideOn.length ? { ...rest, hideOn } : rest });
              }}
            />
            Hide on {device}
          </label>
        ))}
    </InspectorSection>
  );
}
