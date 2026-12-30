import { useState, type CSSProperties } from "react";
import { X } from "lucide-react";
import {
  maxThresholds,
  thresholdOps,
  type ThresholdOp,
  type ThresholdRule,
} from "@uptimehmi/model/screens.ts";
import { InspectorSection } from "./InspectorSection.tsx";

const presets: Array<[string, string]> = [
  ["#dc2626", "Red"],
  ["#d97706", "Amber"],
  ["#16a34a", "Green"],
  ["#2563eb", "Blue"],
  ["#9333ea", "Purple"],
];

const opText: Record<ThresholdOp, string> = {
  ">=": "at or above",
  ">": "above",
  "<=": "at or below",
  "<": "below",
  "==": "equal to",
};

const swatch = (color: string): CSSProperties => ({
  display: "block",
  width: 12,
  height: 12,
  borderRadius: 3,
  background: color,
  boxShadow: "0 0 0 1px var(--line)",
});

// The native picker only understands #rrggbb, so short and alpha forms are widened or trimmed for display.
function pickerHex(color: string) {
  if (/^#[0-9a-f]{3}$/i.test(color)) return color.replace(/[0-9a-f]/gi, (c) => c + c);
  if (/^#[0-9a-f]{6}([0-9a-f]{2})?$/i.test(color)) return color.slice(0, 7);
  return "#808080";
}

function RuleRow({
  rule,
  index,
  unit,
  onChange,
  onRemove,
}: {
  rule: ThresholdRule;
  index: number;
  unit?: string;
  onChange: (next: ThresholdRule) => void;
  onRemove: () => void;
}) {
  // Holds the raw text while typing so partial entries like "-" or "" are not snapped back.
  const [draft, setDraft] = useState<string | null>(null);
  const name = `Limit ${index + 1}`;
  return (
    <div className="sb-appear">
      <div className="sb-row">
        <select
          aria-label={`${name} operator`}
          title={`Colour when the value is ${opText[rule.op]} the limit`}
          value={rule.op}
          onChange={(e) => onChange({ ...rule, op: e.target.value as ThresholdOp })}
        >
          {thresholdOps.map((op) => (
            <option key={op} value={op}>
              {op}
            </option>
          ))}
        </select>
        <input
          type="number"
          step="any"
          aria-label={`${name} value`}
          value={draft ?? String(rule.value)}
          onChange={(e) => {
            setDraft(e.target.value);
            const value = Number(e.target.value);
            if (e.target.value.trim() !== "" && Number.isFinite(value))
              onChange({ ...rule, value });
          }}
          onBlur={() => setDraft(null)}
        />
        {unit && <span className="mono">{unit}</span>}
        <input
          type="color"
          aria-label={`${name} colour`}
          title={rule.color}
          value={pickerHex(rule.color)}
          onChange={(e) => onChange({ ...rule, color: e.target.value })}
        />
        <button
          type="button"
          className="sb-remove"
          aria-label={`Remove ${name.toLowerCase()}`}
          title="Remove limit"
          onClick={onRemove}
        >
          <X size={12} />
        </button>
      </div>
      <div className="sb-row">
        <div className="sb-appear-seg" role="group" aria-label={`${name} quick colours`}>
          {presets.map(([color, label]) => (
            <button
              key={color}
              type="button"
              title={label}
              aria-label={label}
              aria-pressed={rule.color.toLowerCase() === color}
              onClick={() => onChange({ ...rule, color })}
            >
              <i aria-hidden="true" style={swatch(color)} />
            </button>
          ))}
        </div>
        <label className="sb-check">
          <input
            type="checkbox"
            checked={!!rule.blink}
            onChange={(e) => onChange({ ...rule, blink: e.target.checked })}
          />
          Blink
        </label>
        <label className="sb-check" title="Paint the whole widget in this colour">
          <input
            type="checkbox"
            checked={!!rule.fill}
            onChange={(e) => onChange({ ...rule, fill: e.target.checked })}
          />
          Fill
        </label>
      </div>
    </div>
  );
}

export function ThresholdEditor({
  rules,
  onChange,
  unit,
}: {
  rules: ThresholdRule[];
  onChange: (next: ThresholdRule[]) => void;
  unit?: string;
}) {
  const update = (index: number, rule: ThresholdRule) =>
    onChange(rules.map((r, i) => (i === index ? rule : r)));
  const add = () => {
    const last = rules.at(-1);
    onChange([
      ...rules,
      { op: ">=", value: last?.value ?? 0, color: presets[rules.length % presets.length][0] },
    ]);
  };
  return (
    <InspectorSection title="Colour limits">
      {!rules.length && (
        <small>
          No limits. The first matching limit, top to bottom, sets the colour. On/off tags compare
          as 1 and 0.
        </small>
      )}
      {rules.map((rule, i) => (
        <RuleRow
          key={i}
          rule={rule}
          index={i}
          unit={unit}
          onChange={(next) => update(i, next)}
          onRemove={() => onChange(rules.filter((_, j) => j !== i))}
        />
      ))}
      <button
        type="button"
        disabled={rules.length >= maxThresholds}
        onClick={add}
        title={rules.length >= maxThresholds ? `Up to ${maxThresholds} limits` : undefined}
      >
        + Add limit
      </button>
    </InspectorSection>
  );
}
