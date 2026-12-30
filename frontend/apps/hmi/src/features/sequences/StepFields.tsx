import { formatValue } from "@uptimehmi/screens/layout/format.ts";
import { limits, operators, type Step } from "@uptimehmi/model/program.ts";
import type { Values } from "@uptimehmi/model/tags.ts";
import {
  kinds,
  newStep,
  numberText,
  stepNumber,
  summary,
  type Choices,
  type Lookup,
} from "./sequenceModel.ts";

export function StepFields({
  steps,
  index,
  values,
  choices,
  tagById,
  update,
}: {
  steps: Step[];
  index: number;
  values: Values;
  choices: Choices;
  tagById: Lookup;
  update: (step: Step) => void;
}) {
  const step = steps[index];
  const tag = "tag" in step ? tagById(step.tag) : null;
  const maxTarget = step.kind === "repeat" ? index : steps.length;
  const options = step.kind === "write" ? choices.writable : choices.readable;
  return (
    <>
      <label>
        Action
        <select
          value={step.kind}
          onChange={(e) => update(newStep(e.target.value as Step["kind"], index + 1, choices))}
        >
          {Object.entries(kinds).map(([key, item]) => (
            <option key={key} value={key} disabled={key === "repeat" && !index}>
              {item.label}
            </option>
          ))}
        </select>
      </label>
      {tag && "tag" in step && (
        <>
          <label>
            <span>
              Tag{" "}
              <span className="seq-live">
                Live: {`${formatValue(tag, values[tag.id])} ${tag.unit}`.trim()}
              </span>
            </span>
            <select
              value={step.tag}
              onChange={(e) => {
                const next = tagById(e.target.value);
                const value = next.type === "boolean" ? true : next.min;
                update(
                  step.kind === "write"
                    ? { ...step, tag: next.id, value }
                    : { ...step, tag: next.id, value, op: next.type === "boolean" ? "==" : ">=" },
                );
              }}
            >
              {!options.some((t) => t.id === step.tag) && (
                <option value={step.tag} disabled>
                  {tag.label} · not available
                </option>
              )}
              {options.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.label}
                  {"node" in t ? " · PLC" : ""}
                </option>
              ))}
            </select>
          </label>
          <div className="seq-pair">
            {"op" in step && (
              <label>
                Comparison
                <select
                  value={step.op}
                  onChange={(e) => update({ ...step, op: e.target.value as typeof step.op })}
                >
                  {operators
                    .filter((op) => tag.type === "number" || op === "==" || op === "!=")
                    .map((op) => (
                      <option key={op}>{op}</option>
                    ))}
                </select>
              </label>
            )}
            <label>
              Value {tag.unit && `(${tag.unit})`}
              {typeof step.value === "boolean" ? (
                <select
                  value={String(step.value)}
                  onChange={(e) => update({ ...step, value: e.target.value === "true" })}
                >
                  <option value="true">On</option>
                  <option value="false">Off</option>
                </select>
              ) : (
                <input
                  type="number"
                  min={tag.min}
                  max={tag.max}
                  step="any"
                  value={numberText(step.value)}
                  onChange={(e) => update({ ...step, value: e.target.valueAsNumber })}
                />
              )}
            </label>
          </div>
        </>
      )}
      {(step.kind === "wait" || step.kind === "until") && (
        <label>
          {step.kind === "wait" ? "Duration" : "Timeout"} (seconds)
          <input
            type="number"
            min={0.5}
            step={0.5}
            max={limits.seconds}
            value={numberText(step.kind === "wait" ? step.seconds : step.timeout)}
            onChange={(e) =>
              update(
                step.kind === "wait"
                  ? { ...step, seconds: e.target.valueAsNumber }
                  : { ...step, timeout: e.target.valueAsNumber },
              )
            }
          />
        </label>
      )}
      {"to" in step && (
        <label>
          {step.kind === "repeat" ? "Repeat from" : "Jump to"}
          <select
            value={step.to <= maxTarget ? step.to : 0}
            onChange={(e) => update({ ...step, to: Number(e.target.value) })}
          >
            <option disabled value={0}>
              Choose step
            </option>
            {steps.slice(0, maxTarget).map((s, i) => (
              <option key={i} value={i + 1}>
                {stepNumber(i + 1)} · {kinds[s.kind].label} · {summary(s, tagById)}
              </option>
            ))}
          </select>
        </label>
      )}
      {step.kind === "repeat" && (
        <label>
          Additional passes
          <input
            type="number"
            min={1}
            max={limits.repeats}
            value={numberText(step.times)}
            onChange={(e) => update({ ...step, times: e.target.valueAsNumber })}
          />
        </label>
      )}
    </>
  );
}
