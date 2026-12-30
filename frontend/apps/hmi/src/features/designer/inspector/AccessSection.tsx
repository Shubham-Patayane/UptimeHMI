import type { Mapping } from "@uptimehmi/model/opc.ts";
import type { Widget } from "@uptimehmi/model/screens.ts";
import type { Tag } from "@uptimehmi/model/tags.ts";
import { RoleChoices } from "../../../components/RoleChoices.tsx";
import { withBehavior } from "../widgetBehavior.ts";
import { InspectorRow } from "./InspectorRow.tsx";
import { InspectorSection } from "./InspectorSection.tsx";
import type { UpdateWidget } from "./scope.ts";

type Props = { widget: Widget; tag: Tag | undefined; onChange: UpdateWidget };

/** Who may use a control, within which limits, and whether it asks first. */
export function AccessSection({ widget, tag, onChange }: Props) {
  const { behavior } = widget;
  const momentary = widget.kind === "button" && widget.action === "momentary";
  const plcRoles = (tag as Partial<Mapping> | undefined)?.writeRoles;
  return (
    <InspectorSection title="Access">
      {/* A preset picker has its own question, and a momentary button works only while it is held. */}
      {widget.kind !== "recipe" && (!momentary || behavior?.confirm) && (
        <label className="sb-check">
          <input
            type="checkbox"
            checked={!!behavior?.confirm}
            onChange={(e) => onChange(withBehavior(widget, { confirm: e.target.checked }))}
          />
          Ask before writing
        </label>
      )}
      <InspectorRow name="Roles">
        <div className="sb-appear-checks" role="group" aria-label="Who may use it">
          <RoleChoices
            className="sb-check sb-role"
            roles={behavior?.roles ?? []}
            onChange={(roles) =>
              onChange(withBehavior(widget, { roles: roles.length ? roles : undefined }))
            }
          />
        </div>
      </InspectorRow>
      {tag?.type === "number" && (
        <InspectorRow name="Allowed range">
          <div className="sb-box">
            {(["min", "max"] as const).map((key) => (
              <input
                key={key}
                type="number"
                step="any"
                aria-label={key === "min" ? "Lowest allowed value" : "Highest allowed value"}
                placeholder={String(tag[key])}
                value={behavior?.[key] ?? ""}
                onChange={(e) => {
                  const limit = e.target.value === "" ? undefined : Number(e.target.value);
                  onChange(withBehavior(widget, { [key]: limit }), true);
                }}
              />
            ))}
          </div>
        </InspectorRow>
      )}
      <small>
        For this control only.{" "}
        {plcRoles
          ? `The tag itself takes writes from ${plcRoles.join(" and ")}.`
          : "To limit the tag everywhere, set its roles in PLC connection."}
      </small>
    </InspectorSection>
  );
}
