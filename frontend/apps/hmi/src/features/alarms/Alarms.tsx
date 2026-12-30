import { useState } from "react";
import { CardHead } from "../../components/CardHead.tsx";
import {
  alarmCondition,
  alarmLimit,
  type AlarmRule,
  type ShelveMinutes,
} from "@uptimehmi/model/alarms.ts";
import type { Source } from "@uptimehmi/model/opc.ts";
import type { Alarm, Shelf } from "@uptimehmi/model/records.ts";
import { tags, type Values } from "@uptimehmi/model/tags.ts";
import { BellRing, History, ListChecks, Plus } from "lucide-react";
import { Empty } from "../../components/Empty.tsx";
import { RowTable } from "../../components/RowTable.tsx";
import { AlarmOccurrence, OccurrenceList } from "./AlarmOccurrence.tsx";
import { NotifySettings } from "./NotifySettings.tsx";
import { RuleForm } from "./RuleForm.tsx";
import { RuleRow } from "./RuleRow.tsx";
import "./alarms.css";
import "./occurrences.css";
import "./rules.css";

type Props = {
  rules?: AlarmRule[];
  events: Alarm[];
  values: Values;
  online: boolean;
  source: Source;
  acknowledge?: (id: number) => Promise<void>;
  save?: (rules: AlarmRule[]) => Promise<void>;
  shelves?: Shelf[];
  shelve?: (ruleId: string, minutes: ShelveMinutes, reason: string) => Promise<void>;
  unshelve?: (ruleId: string) => Promise<void>;
  /** Admins edit the station's notification settings here. */
  notifications?: boolean;
};

/** The alarm page: active alarms, the rules that raise them, and the history. */
export function Alarms({
  rules,
  events,
  values,
  online,
  source,
  acknowledge,
  save,
  shelves = [],
  shelve,
  unshelve,
  notifications,
}: Props) {
  const [editing, edit] = useState<AlarmRule | "new">();
  const [shelving, setShelving] = useState("");
  const [busy, setBusy] = useState(false);
  const active = events.filter((a) => a.clearedAt === null);
  const history = events.filter((a) => a.clearedAt !== null);
  const signals = [...tags, ...source.tags];
  const unavailable = (rule: AlarmRule) =>
    alarmCondition(rule, online ? values[rule.tag] : undefined) === "unavailable";
  const missing = rules?.filter(unavailable).length ?? 0;

  async function publish(next: AlarmRule[]) {
    if (!save) return;
    setBusy(true);
    try {
      await save(next);
    } finally {
      setBusy(false);
    }
  }

  const occurrence = (alarm: Alarm) => {
    const rule = rules?.find((r) => r.id === alarm.ruleId);
    return (
      <AlarmOccurrence
        key={alarm.id}
        alarm={alarm}
        unavailable={!!rule && unavailable(rule)}
        online={online}
        acknowledge={acknowledge}
      />
    );
  };

  return (
    <div className="stack alarms">
      <section className="card">
        <CardHead
          icon={BellRing}
          title="Active alarms"
          count={active.length}
          note="Acknowledging records who saw the alarm. It does not clear it."
        />
        {active.length ? (
          <OccurrenceList>{active.map(occurrence)}</OccurrenceList>
        ) : (
          <Empty>No active alarms.</Empty>
        )}
        {missing > 0 && (
          <div className="setting danger" role="status">
            Signal data unavailable for {missing} enabled {missing === 1 ? "rule" : "rules"}. Last
            alarm states retained.
          </div>
        )}
      </section>
      {!rules ? (
        <p className="banner">
          This station does not report configurable alarm rules. Check the server version.
        </p>
      ) : (
        <section className="card">
          <CardHead
            icon={ListChecks}
            title="Signal rules"
            count={rules.length}
            note="Monitoring only · No control actions"
          >
            {save && (
              <button
                className="btn primary"
                disabled={busy || !!editing || rules.length >= alarmLimit}
                onClick={() => edit("new")}
              >
                <Plus />
                Add rule
              </button>
            )}
          </CardHead>
          {save && editing && (
            <fieldset disabled={busy} className="alarm-editor">
              <RuleForm
                rules={rules}
                source={source}
                rule={editing === "new" ? undefined : editing}
                publish={publish}
                cancel={() => edit(undefined)}
              />
            </fieldset>
          )}
          {!rules.length && !editing && <Empty>No signal rules configured.</Empty>}
          {rules.length > 0 && (
            <RowTable
              className="rule-lines"
              columns={["Alarm", "Severity", "Signal", "Trigger", "Options", "State", ""]}
            >
              {rules.map((rule) => (
                <RuleRow
                  key={rule.id}
                  rule={rule}
                  signal={signals.find((t) => t.id === rule.tag)!}
                  reading={online ? values[rule.tag] : undefined}
                  raised={active.some((a) => a.ruleId === rule.id)}
                  shelf={shelves.find((s) => s.ruleId === rule.id)}
                  online={online}
                  busy={busy || !!editing}
                  shelving={shelving === rule.id}
                  shelvingBusy={!!shelving}
                  setShelving={(open) => setShelving(open ? rule.id : "")}
                  shelve={shelve}
                  unshelve={unshelve}
                  onEdit={save && (() => edit(rule))}
                  onRemove={
                    save &&
                    (() => void publish(rules.filter((r) => r.id !== rule.id)).catch(() => {}))
                  }
                />
              ))}
            </RowTable>
          )}
        </section>
      )}
      <section className="card">
        <CardHead
          icon={History}
          title="Recent alarm history"
          note="Ended occurrences · newest raised first"
        />
        {history.length ? (
          <OccurrenceList>{history.map(occurrence)}</OccurrenceList>
        ) : (
          <Empty>No ended alarms recorded.</Empty>
        )}
      </section>
      {notifications && <NotifySettings online={online} />}
    </div>
  );
}
