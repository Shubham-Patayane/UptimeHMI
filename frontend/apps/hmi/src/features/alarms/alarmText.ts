import { isHigh, resetPoint, type AlarmRule } from "@uptimehmi/model/alarms.ts";
import { isModbus } from "@uptimehmi/model/modbus.ts";
import { isShared } from "@uptimehmi/model/sharedTags.ts";
import { isVirtual } from "@uptimehmi/model/virtual.ts";

/** Where the signal of an alarm comes from. */
export function origin(tag?: string) {
  if (!tag) return "Legacy station";
  if (isModbus({ id: tag })) return "Modbus";
  if (isShared({ id: tag })) return "Other project";
  return tag.startsWith("ua_") ? "OPC UA" : isVirtual({ id: tag }) ? "Calc" : "Simulator";
}

const levelNames = { hihi: "HiHi ≥", high: "Hi ≥", low: "Lo ≤", lolo: "LoLo ≤" };

/** When a rule raises and resets, in words. An on/off rule has no separate reset. */
export function trigger(rule: AlarmRule, unit: string) {
  if (rule.kind === "state") return { raise: `Raise when ${rule.state ? "on" : "off"}` };
  const high = isHigh(rule.kind);
  const comparison = rule.hysteresis ? (high ? "≤" : "≥") : high ? "<" : ">";
  return {
    raise: `${levelNames[rule.kind]} ${rule.threshold} ${unit}`,
    reset: `Reset ${comparison} ${resetPoint(rule)} ${unit}`,
  };
}

/** The extras a rule uses: its delays and whether it notifies people. */
export function options(rule: AlarmRule) {
  const used: string[] = [];
  if (rule.onDelayMs) used.push(`On-delay ${rule.onDelayMs / 1000} s`);
  if (rule.offDelayMs) used.push(`Off-delay ${rule.offDelayMs / 1000} s`);
  if (rule.notify) used.push("Notifies");
  return used;
}

/** Why an alarm ended. */
export const reasons = {
  normal: "Returned to normal",
  changed: "Trigger changed",
  removed: "Rule removed",
  disabled: "Rule disabled",
  restart: "Simulator restarted",
  shelved: "Shelved",
};
