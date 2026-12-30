import assert from "node:assert/strict";
import { test } from "vitest";
import { emptySource, type Mapping } from "@uptimehmi/model/opc.ts";
import { parseProject } from "@uptimehmi/model/project.ts";
import {
  blankReport,
  hourMs,
  maxRangeMs,
  parseReports,
  periodRange,
  rangeProblem,
  type ReportDef,
  reportLimit,
} from "@uptimehmi/model/reports.ts";
import { defaultLayout } from "@uptimehmi/model/screens.ts";
import { defaultProgram } from "@uptimehmi/model/program.ts";
import { tags } from "@uptimehmi/model/tags.ts";

// The station revalidates with backend/uptime_hmi/reports.py; both must accept and reject the same definitions.
const shift: ReportDef = {
  id: "shift",
  name: "Shift report",
  tags: ["level", "flow"],
  period: "shift-8h",
  sections: ["summary", "alarms", "trend", "activity"],
  schedule: "shift",
  at: "06:00",
  retention: 2,
};
const pressure: Mapping = {
  id: "ua_pressure",
  node: "ns=1;s=P",
  type: "number",
  label: "Pressure",
  unit: "bar",
  min: 0,
  max: 10,
  writable: false,
};

test("projects saved before reports existed load with none", () => {
  const project = parseProject({
    name: "Plant",
    layout: defaultLayout,
    program: defaultProgram,
    recipes: [],
    opc: emptySource,
  });
  assert.deepEqual(project.reports, []);
  const withReports = parseProject({
    ...project,
    reports: [{ ...shift, name: " Shift report ", sections: ["trend", "summary"] }],
  });
  assert.deepEqual(withReports.reports, [{ ...shift, sections: ["summary", "trend"] }]);
});

test("report definitions are bounded, typed and bound to numeric signals", () => {
  for (const change of [
    { id: "two words" },
    { name: " " },
    { name: "x".repeat(49) },
    { tags: ["pump"] },
    { tags: ["unknown"] },
    { tags: ["level", "level"] },
    { tags: Array(33).fill("level") },
    { period: "month" },
    { sections: [] },
    { sections: ["summary", "summary"] },
    { sections: ["charts"] },
    { schedule: "hourly" },
    { at: "24:00" },
    { at: "6:00" },
    { retention: 0 },
    { retention: 101 },
    { retention: 1.5 },
    { retention: true },
    { period: "custom" },
    { extra: 1 },
  ])
    assert.throws(
      () => parseReports([{ ...shift, ...change }], tags),
      Error,
      JSON.stringify(change),
    );
  assert.throws(() => parseReports([shift, shift], tags), /unique/);
  assert.throws(
    () =>
      parseReports(
        Array.from({ length: reportLimit + 1 }, (_, i) => ({ ...shift, id: `r${i}` })),
        tags,
      ),
    /up to 16/,
  );
  assert.deepEqual(
    parseReports([{ ...shift, tags: ["ua_pressure"] }], [...tags, pressure])[0].tags,
    ["ua_pressure"],
  );
  assert.deepEqual(
    parseReports([{ ...shift, period: "custom", schedule: "none" }], tags)[0].period,
    "custom",
  );
  assert.doesNotThrow(() => parseReports([blankReport("new-1", ["level"])], tags));
});

test("periods end now; custom ranges are explicit and limited to the stored week", () => {
  const now = 10 * 24 * hourMs;
  assert.deepEqual(periodRange("shift-8h", now), { from: now - 8 * hourMs, to: now });
  assert.deepEqual(periodRange("day", now), { from: now - 24 * hourMs, to: now });
  assert.deepEqual(periodRange("week", now), { from: now - maxRangeMs, to: now });
  assert.deepEqual(periodRange("custom", now, { from: 5, to: 9 }), { from: 5, to: 9 });
  assert.throws(() => periodRange("custom", now));
  assert.equal(rangeProblem(periodRange("week", now), now), "");
  assert.match(rangeProblem({ from: 9, to: 9 }, now), /before/);
  assert.match(rangeProblem({ from: NaN, to: 9 }, now), /before/);
  assert.match(rangeProblem({ from: now - maxRangeMs - 1, to: now }, now), /7 days/);
  assert.match(
    rangeProblem({ from: now - maxRangeMs - 2, to: now - 2 * hourMs }, now),
    /keeps 7 days/,
  );
});
