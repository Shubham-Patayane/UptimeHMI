import { useState } from "react";
import { Save } from "lucide-react";
import {
  levels,
  maxDelayMs,
  parseAlarms,
  severities,
  type AlarmRule,
  type Level,
  type Severity,
} from "@uptimehmi/model/alarms.ts";
import type { Source } from "@uptimehmi/model/opc.ts";
import { tags } from "@uptimehmi/model/tags.ts";
import { newId } from "@uptimehmi/model/newId.ts";
import { TagOptions } from "@uptimehmi/screens/TagOptions.tsx";
import { FormButtons } from "../../components/FormButtons.tsx";
import { ErrorText } from "../../components/ErrorText.tsx";

type Props = {
  source: Source;
  rules: AlarmRule[];
  rule?: AlarmRule;
  /** The signal a new rule starts with. */
  tag?: string;
  cancel: () => void;
  publish: (rules: AlarmRule[]) => Promise<void>;
};

export function RuleForm({ source, rules, rule, tag: initial, cancel, publish }: Props) {
  const signals = [...tags, ...source.tags];
  const [tag, setTag] = useState(rule?.tag ?? initial ?? signals[0].id);
  const [error, setError] = useState("");
  const signal = signals.find((item) => item.id === tag)!;
  const original = rule?.tag === tag ? rule : undefined;
  const numeric = original?.kind !== "state" ? original : undefined;
  return (
    <form
      className="file card-form alarm-form"
      onSubmit={async (e) => {
        e.preventDefault();
        setError("");
        const data = new FormData(e.currentTarget);
        const severity = data.get("severity") as Severity;
        const kind = data.get("kind") as Level;
        const common = {
          id: rule?.id ?? newId(),
          tag,
          label: String(data.get("label")),
          enabled: data.has("enabled"),
          severity: severities.includes(severity) ? severity : "warning",
          onDelayMs: Math.round(Number(data.get("onDelay")) * 1000),
          offDelayMs: Math.round(Number(data.get("offDelay")) * 1000),
          notify: data.has("notify"),
        };
        const next: AlarmRule =
          signal.type === "boolean"
            ? { ...common, kind: "state", state: data.get("state") === "true" }
            : {
                ...common,
                kind: levels.includes(kind) ? kind : "high",
                threshold: Number(data.get("threshold")),
                hysteresis: Number(data.get("hysteresis")),
              };
        try {
          const updated = rule ? rules.map((r) => (r.id === rule.id ? next : r)) : [...rules, next];
          await publish(parseAlarms(updated, signals));
          cancel();
        } catch (err) {
          setError((err as Error).message);
        }
      }}
    >
      <h3>{rule ? `Edit alarm · ${rule.label}` : "New alarm"}</h3>
      <div className="alarm-fields">
        <label>
          Alarm label
          <input autoFocus name="label" defaultValue={rule?.label} required maxLength={48} />
        </label>
        <label>
          Signal
          <select value={tag} onChange={(e) => setTag(e.target.value)}>
            <TagOptions source={source} />
          </select>
        </label>
        <label>
          Severity
          <select name="severity" defaultValue={rule?.severity ?? "warning"}>
            <option value="info">Info</option>
            <option value="warning">Warning</option>
            <option value="critical">Critical</option>
          </select>
        </label>
        <label>
          On-delay (s)
          <input
            name="onDelay"
            type="number"
            min={0}
            max={maxDelayMs / 1000}
            step="0.001"
            required
            defaultValue={(rule?.onDelayMs ?? 0) / 1000}
          />
        </label>
        <label>
          Off-delay (s)
          <input
            name="offDelay"
            type="number"
            min={0}
            max={maxDelayMs / 1000}
            step="0.001"
            required
            defaultValue={(rule?.offDelayMs ?? 0) / 1000}
          />
        </label>
      </div>
      <div key={tag} className="alarm-fields">
        {signal.type === "boolean" ? (
          <label>
            Raise when
            <select
              name="state"
              defaultValue={original?.kind === "state" ? String(original.state) : "true"}
            >
              <option value="true">On (true)</option>
              <option value="false">Off (false)</option>
            </select>
          </label>
        ) : (
          <>
            <label>
              Raise when
              <select name="kind" defaultValue={numeric?.kind ?? "high"}>
                <option value="hihi">HiHi (≥ threshold)</option>
                <option value="high">Hi (≥ threshold)</option>
                <option value="low">Lo (≤ threshold)</option>
                <option value="lolo">LoLo (≤ threshold)</option>
              </select>
            </label>
            <label>
              Threshold ({signal.min}–{signal.max} {signal.unit})
              <input
                name="threshold"
                type="number"
                min={signal.min}
                max={signal.max}
                step="any"
                required
                defaultValue={numeric?.threshold}
              />
            </label>
            <label>
              Hysteresis {signal.unit}
              <input
                name="hysteresis"
                type="number"
                min={0}
                step="any"
                required
                defaultValue={numeric?.hysteresis ?? 0}
              />
            </label>
          </>
        )}
      </div>
      {signal.type === "number" && (
        <small>
          HiHi and Hi reset below the threshold, Lo and LoLo above it. Hysteresis sets the distance
          back to reset.
        </small>
      )}
      <small>
        The condition must hold for the on-delay before the alarm raises, and be clear for the
        off-delay before it ends.
      </small>
      {rule && (
        <small>
          Disabling or changing the trigger ends its active record. A new trigger requires its own
          acknowledgement.
        </small>
      )}
      <ErrorText>{error}</ErrorText>
      <FormButtons submit="Publish rule" icon={Save} onCancel={cancel}>
        <label className="alarm-enable">
          <input type="checkbox" name="enabled" defaultChecked={rule?.enabled ?? true} /> Enabled
        </label>
        <label className="alarm-enable">
          <input type="checkbox" name="notify" defaultChecked={rule?.notify ?? false} /> Notify
        </label>
      </FormButtons>
    </form>
  );
}
