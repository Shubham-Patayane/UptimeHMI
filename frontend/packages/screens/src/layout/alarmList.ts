import type { Alarm } from "@uptimehmi/model/records.ts";

/** Server occurrences drive the list, so every panel shows the same acknowledgements. */
export function alarmListRows(alarms: Alarm[], unackedOnly: boolean) {
  const active = alarms.filter((a) => a.clearedAt === null);
  const unacked = active.filter((a) => a.ackAt === null);
  return { active, unacked, shown: unackedOnly ? unacked : active };
}
