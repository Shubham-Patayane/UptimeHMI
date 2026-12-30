import type { Tag } from "@uptimehmi/model/tags.ts";
import { virtualLimits, type Trigger } from "@uptimehmi/model/virtual.ts";
import { newTrigger, triggerKinds } from "./scriptModel.ts";

export function TriggerFields({
  trigger,
  signals,
  update,
}: {
  trigger: Trigger;
  signals: Tag[];
  update: (t: Trigger) => void;
}) {
  return (
    <div className="logic-fields">
      <label>
        Trigger
        <select
          value={trigger.kind}
          onChange={(e) => update(newTrigger(e.target.value as Trigger["kind"], signals))}
        >
          {Object.entries(triggerKinds).map(([key, label]) => (
            <option key={key} value={key}>
              {label}
            </option>
          ))}
        </select>
      </label>
      {trigger.kind === "change" && (
        <label>
          Tag
          <select value={trigger.tag} onChange={(e) => update({ ...trigger, tag: e.target.value })}>
            {signals.map((t) => (
              <option key={t.id} value={t.id}>
                {t.label} · {t.id}
              </option>
            ))}
          </select>
        </label>
      )}
      {(trigger.kind === "rising" || trigger.kind === "falling") && (
        <label>
          On/off expression
          <input
            className="mono"
            value={trigger.expression}
            maxLength={virtualLimits.expression}
            onChange={(e) => update({ ...trigger, expression: e.target.value })}
          />
        </label>
      )}
      {trigger.kind === "interval" && (
        <label>
          Seconds (1–{virtualLimits.interval})
          <input
            type="number"
            min={1}
            max={virtualLimits.interval}
            step={1}
            value={Number.isFinite(trigger.seconds) ? trigger.seconds : ""}
            onChange={(e) => update({ ...trigger, seconds: e.target.valueAsNumber })}
          />
        </label>
      )}
      {trigger.kind === "schedule" && (
        <label>
          Station time
          <input
            type="time"
            value={trigger.time}
            required
            onChange={(e) => update({ ...trigger, time: e.target.value })}
          />
        </label>
      )}
    </div>
  );
}
