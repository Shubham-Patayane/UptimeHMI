import { alarmCondition, type AlarmRule, type ShelveMinutes } from "@uptimehmi/model/alarms.ts";
import type { Shelf } from "@uptimehmi/model/records.ts";
import type { Tag, Value } from "@uptimehmi/model/tags.ts";
import { stamp } from "@uptimehmi/model/time.ts";
import { formatValue } from "@uptimehmi/screens/layout/format.ts";
import { Row } from "../../components/RowTable.tsx";
import { RuleActions } from "./RuleActions.tsx";
import { ShelveForm } from "./ShelveForm.tsx";
import { options, origin, trigger } from "./alarmText.ts";

type Props = {
  rule: AlarmRule;
  signal: Tag;
  /** The last value of the signal, undefined while there is none. */
  reading: Value | undefined;
  /** An alarm of this rule is active. */
  raised: boolean;
  shelf?: Shelf;
  online: boolean;
  busy: boolean;
  /** This rule, or any rule, is being shelved. */
  shelving: boolean;
  shelvingBusy: boolean;
  setShelving: (open: boolean) => void;
  shelve?: (ruleId: string, minutes: ShelveMinutes, reason: string) => Promise<void>;
  unshelve?: (ruleId: string) => Promise<void>;
  onEdit?: () => void;
  onRemove?: () => void;
};

function ruleStatus(rule: AlarmRule, condition: string, raised: boolean, shelved: boolean) {
  if (!rule.enabled) return "Disabled";
  if (shelved) return "Shelved";
  if (condition === "unavailable") return "Unavailable";
  if (raised) return "Active";
  if (condition !== "raise") return "Normal";
  return rule.onDelayMs ? "On-delay running" : "Awaiting sample";
}

/** One alarm rule: what it watches, its state, and buttons to shelve, edit and remove it. */
export function RuleRow({
  rule,
  signal,
  reading,
  raised,
  shelf,
  online,
  busy,
  shelving,
  shelvingBusy,
  setShelving,
  shelve,
  unshelve,
  onEdit,
  onRemove,
}: Props) {
  const condition = alarmCondition(rule, reading);
  const status = ruleStatus(rule, condition, raised, !!shelf);
  const { raise, reset } = trigger(rule, signal.unit);
  const alert = !shelf && (raised || condition === "unavailable");
  return (
    <Row>
      <b>{rule.label}</b>
      <span className="alarm-severity">{rule.severity}</span>
      <div className="rule-signal">
        {signal.label}
        <small className="mono">
          {origin(rule.tag)} · {rule.tag}
        </small>
      </div>
      <div className="rule-trigger">
        {raise}
        {reset && <small>{reset}</small>}
      </div>
      <div className="rule-options">
        {options(rule).map((option) => (
          <div key={option}>{option}</div>
        ))}
      </div>
      <div className={`rule-state ${alert ? "danger" : ""}`}>
        {status}
        {rule.enabled && condition !== "unavailable" && (
          <small>
            {formatValue(signal, reading)} {signal.unit}
          </small>
        )}
      </div>
      <RuleActions
        label={rule.label}
        shelved={!!shelf}
        online={online}
        busy={busy}
        shelvingBusy={shelvingBusy}
        onShelve={shelve && (() => setShelving(true))}
        onUnshelve={unshelve && (() => void unshelve(rule.id).catch(() => {}))}
        onEdit={onEdit}
        onRemove={onRemove}
      />
      {shelf && (
        <small className="alarm-shelf">
          Shelved by {shelf.by} ·{" "}
          {shelf.until === null ? "until unshelved" : `until ${stamp(shelf.until)}`} ·{" "}
          {shelf.reason}
        </small>
      )}
      {shelve && shelving && (
        <ShelveForm
          label={rule.label}
          cancel={() => setShelving(false)}
          shelve={(minutes, reason) =>
            shelve(rule.id, minutes, reason).then(() => setShelving(false))
          }
        />
      )}
    </Row>
  );
}
