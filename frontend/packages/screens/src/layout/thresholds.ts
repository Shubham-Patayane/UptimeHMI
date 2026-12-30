import type { ThresholdOp, ThresholdRule } from "@uptimehmi/model/screens.ts";

const equalTolerance = 1e-9;

function matches(op: ThresholdOp, value: number, limit: number) {
  switch (op) {
    case ">=":
      return value >= limit;
    case ">":
      return value > limit;
    case "<=":
      return value <= limit;
    case "<":
      return value < limit;
    case "==":
      return Math.abs(value - limit) < equalTolerance;
  }
}

// Rules are checked top to bottom so the author controls priority by ordering them. On/off tags compare as 1 and 0.
export function evaluateThresholds(
  rules: readonly ThresholdRule[] | undefined,
  value: number | boolean | string | undefined,
): { color: string; blink: boolean; fill: boolean } | null {
  const number = typeof value === "boolean" ? Number(value) : value;
  if (!rules?.length || typeof number !== "number" || !Number.isFinite(number)) return null;
  const hit = rules.find((rule) => matches(rule.op, number, rule.value));
  return hit ? { color: hit.color, blink: !!hit.blink, fill: !!hit.fill } : null;
}
