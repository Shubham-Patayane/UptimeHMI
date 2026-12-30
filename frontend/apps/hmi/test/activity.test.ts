import assert from "node:assert/strict";
import { test } from "vitest";
import {
  auditSummary,
  distinct,
  entriesCsv,
  filterEntries,
} from "../src/features/audit/activity.ts";
import { alarmListRows } from "@uptimehmi/screens/layout/alarmList.ts";
import type { Alarm, Entry } from "@uptimehmi/model/records.ts";

const entries: Entry[] = [
  {
    at: Date.UTC(2026, 11, 21, 9, 5),
    actor: "Xavier",
    action: "Acknowledge alarm",
    detail: "High tank level (#7) · warning",
  },
  {
    at: Date.UTC(2026, 11, 21, 9, 4),
    actor: "Yasmin",
    action: "Tag write",
    detail: "speed: 70 → 44",
  },
  { at: Date.UTC(2026, 11, 21, 9, 3), actor: "Xavier", action: "Signed in", detail: "operator" },
];

test("activity filters match user and action independently, empty means all", () => {
  assert.deepEqual(filterEntries(entries, { actor: "", action: "" }), entries);
  assert.deepEqual(
    filterEntries(entries, { actor: "Xavier", action: "" }).map((e) => e.action),
    ["Acknowledge alarm", "Signed in"],
  );
  assert.deepEqual(filterEntries(entries, { actor: "Xavier", action: "Acknowledge alarm" }), [
    entries[0],
  ]);
  assert.deepEqual(filterEntries(entries, { actor: "Yasmin", action: "Acknowledge alarm" }), []);
  assert.deepEqual(distinct(entries, "actor"), ["Xavier", "Yasmin"]);
});

test("audit summary reports an intact chain or the first broken entry", () => {
  assert.equal(
    auditSummary({ intact: true, entries: 1, firstBroken: null, head: "ab" }),
    "Intact · 1 entry",
  );
  assert.equal(
    auditSummary({ intact: true, entries: 4, firstBroken: null, head: "ab" }),
    "Intact · 4 entries",
  );
  assert.equal(
    auditSummary({ intact: false, entries: 3, firstBroken: 4, head: null }),
    "Broken at entry 4",
  );
  assert.equal(
    auditSummary({ intact: false, entries: 0, firstBroken: null, head: null }),
    "Broken",
  );
});

test("activity CSV has a header, UTC times, quoted fields and neutralised formulas", () => {
  const csv = entriesCsv([
    entries[0],
    { at: 0, actor: "Sam", action: "Published project", detail: '=HYPERLINK("x"), line\nbreak' },
  ]);
  assert.equal(
    csv,
    [
      "Time (UTC),User,Action,Detail",
      "2026-12-21T09:05:00.000Z,Xavier,Acknowledge alarm,High tank level (#7) · warning",
      `1970-01-01T00:00:00.000Z,Sam,Published project,"'=HYPERLINK(""x""), line\nbreak"`,
      "",
    ].join("\r\n"),
  );
  assert.equal(entriesCsv([]), "Time (UTC),User,Action,Detail\r\n");
});

test("alarm list rows come from active server occurrences and their acknowledgements", () => {
  const alarm = (id: number, clearedAt: number | null, ackBy: string | null): Alarm => ({
    id,
    ruleId: `r${id}`,
    tag: "level",
    severity: "warning",
    label: `A${id}`,
    raisedAt: 1,
    clearedAt,
    clearReason: clearedAt === null ? null : "normal",
    ackBy,
    ackAt: ackBy ? 2 : null,
  });
  const alarms = [alarm(3, null, null), alarm(2, null, "Xavier"), alarm(1, 5, null)];
  const all = alarmListRows(alarms, false);
  assert.deepEqual(
    all.active.map((a) => a.id),
    [3, 2],
  );
  assert.deepEqual(
    all.unacked.map((a) => a.id),
    [3],
  );
  assert.deepEqual(all.shown, all.active);
  assert.deepEqual(
    alarmListRows(alarms, true).shown.map((a) => a.id),
    [3],
  );
});
