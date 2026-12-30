import { useState } from "react";
import { BellPlus, Pencil } from "lucide-react";
import { alarmLimit, type AlarmRule } from "@uptimehmi/model/alarms.ts";
import type { Tag } from "@uptimehmi/model/tags.ts";
import { Modal } from "@uptimehmi/screens/stage/Modal.tsx";
import type { ScreenEnv } from "@uptimehmi/screens/stage/draw.tsx";
import { trigger } from "../../alarms/alarmText.ts";
import { RuleForm } from "../../alarms/RuleForm.tsx";
import { InspectorSection } from "./InspectorSection.tsx";

/** The alarm rules of the project, and how to publish changed ones. */
export type AlarmRules = {
  list: AlarmRule[];
  /** Left out while this account or the station may not change them. */
  save?: (rules: AlarmRule[]) => Promise<void>;
};

type Props = { tag: Tag; rules: AlarmRules; live: ScreenEnv };

/** The alarm rules on the tag of a widget. They belong to the project, not to the screen. */
export function AlarmsSection({ tag, rules: { list, save }, live }: Props) {
  const [editing, edit] = useState<AlarmRule | "new">();
  const own = list.filter((rule) => rule.tag === tag.id);
  const raised = (rule: AlarmRule) =>
    live.alarms.some((alarm) => alarm.ruleId === rule.id && alarm.clearedAt === null);
  return (
    <InspectorSection title="Alarms">
      {!own.length && <small>No alarm rules on {tag.label}.</small>}
      {own.map((rule) => (
        <div key={rule.id} className="sb-binding sb-rule">
          <div>
            <strong>{rule.label}</strong> · {rule.severity}
            <code>{trigger(rule, tag.unit).raise}</code>
            {!rule.enabled && <small>Disabled</small>}
            {raised(rule) && <small className="danger">Active now</small>}
          </div>
          {save && (
            <button
              type="button"
              aria-label={`Edit alarm ${rule.label}`}
              title="Edit alarm"
              onClick={() => edit(rule)}
            >
              <Pencil size={13} />
            </button>
          )}
        </div>
      ))}
      {save && (
        <button type="button" disabled={list.length >= alarmLimit} onClick={() => edit("new")}>
          <BellPlus size={14} />
          Add alarm
        </button>
      )}
      {save && editing && (
        <Modal title="Alarm rule" fit onClose={() => edit(undefined)}>
          {/* The designer has shortcuts of its own, such as Ctrl+Z; Escape still closes the window. */}
          <div
            className="sb-ask-form"
            onKeyDown={(event) => {
              if (event.key !== "Escape") event.stopPropagation();
            }}
          >
            <RuleForm
              source={live.source}
              rules={list}
              rule={editing === "new" ? undefined : editing}
              tag={tag.id}
              cancel={() => edit(undefined)}
              publish={save}
            />
          </div>
        </Modal>
      )}
    </InspectorSection>
  );
}
