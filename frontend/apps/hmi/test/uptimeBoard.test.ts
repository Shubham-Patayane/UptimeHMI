import { describe, expect, test } from "vitest";
import type { ManagedProject, UptimeSpan } from "@uptimehmi/model/managed.ts";
import { duration, since } from "@uptimehmi/model/time.ts";
import {
  byAttention,
  DAY,
  healthOf,
  percent,
  serverNow,
  uptimeShare,
} from "../src/features/projects/board/health.ts";
import { summary } from "../src/features/projects/board/summary.ts";
import { uptimeEvents } from "../src/features/projects/board/uptimeEvents.ts";

const minute = 60_000;
const now = new Date(2026, 11, 30, 12, 0).getTime();
const span = (state: UptimeSpan["state"], from: number, to: number, note = ""): UptimeSpan => ({
  from: now - from * minute,
  to: now - to * minute,
  state,
  note,
});
const plc = (state: "online" | "retrying") =>
  ({ kind: "opc", name: "Mixer", address: "a", state, tags: 1 }) as const;
const project = (name: string, patch: Partial<ManagedProject> = {}): ManagedProject => ({
  id: name.toLowerCase(),
  name,
  pages: 1,
  tags: 0,
  state: "running",
  panels: 0,
  sequence: false,
  ...patch,
});
const ok = project("Pump");
const alarm = project("Filling", { alarms: { count: 2, label: "Low air" } });
const lost = project("Tank", { plcs: [plc("retrying")], uptime: [span("lost", 12, 0)] });
const failed = project("Boiler", { state: "error" });
const stopped = project("Archive", { state: "stopped" });

describe("the state of a project", () => {
  test.each([
    [ok, "ok"],
    [alarm, "alarm"],
    [{ ...alarm, plcs: [plc("online"), plc("retrying")] }, "lost"],
    [failed, "error"],
    [stopped, "stopped"],
    [project("a", { state: "stopping" }), "stopped"],
    [project("a", { state: "starting" }), "starting"],
  ])("%# is %s", (item, health) => expect(healthOf(item as ManagedProject)).toBe(health));

  test("problems stand first and stopped projects last", () => {
    const sorted = [stopped, ok, alarm, lost].sort(byAttention);
    expect(sorted.map((p) => p.name)).toEqual(["Tank", "Filling", "Pump", "Archive"]);
  });

  test("the time comes from the server", () => {
    expect(serverNow([ok, lost])).toBe(now);
    expect(Math.abs(serverNow([ok]) - Date.now())).toBeLessThan(1000);
  });
});

describe("the uptime", () => {
  test("counts alarms as running and leaves out time stopped on purpose", () => {
    const spans = [
      span("stopped", 900, 100),
      span("ok", 100, 60),
      span("alarm", 60, 10),
      span("lost", 10, 0),
    ];
    expect(uptimeShare(spans, now)).toBe(90);
    expect(uptimeShare([span("stopped", 60, 0)], now)).toBeUndefined();
  });

  test("counts only the last day", () => {
    const day = DAY / minute;
    expect(uptimeShare([span("lost", day * 3, day / 2), span("ok", day / 2, 0)], now)).toBe(50);
  });

  test("shows 100 % only without a break", () => {
    expect(percent(100)).toBe("100 %");
    expect(percent(99.99)).toBe("99.9 %");
    expect(percent(undefined)).toBe("–");
  });
});

describe("the summary", () => {
  test.each([
    [[ok], "", "One project runs normally."],
    [[ok, project("B")], "", "All two projects run normally."],
    [[ok, stopped], "", "One project runs normally and one is stopped."],
    [[alarm], "", "Filling has 2 alarms."],
    [
      [lost, ok],
      "Tank needs you.",
      "Its PLC has not answered for 12 minutes. One project runs normally.",
    ],
    [[failed], "Boiler needs you.", "It stopped after a failure."],
    [[failed, lost], "Boiler and Tank need you.", ""],
    [
      [failed, lost, project("Z", { state: "error" })],
      "Boiler and two other projects need you.",
      "",
    ],
  ])("%#", (projects, lead, text) => expect(summary(projects, now)).toEqual({ lead, text }));
});

describe("what happened", () => {
  test("is told newest first", () => {
    const spans = [
      span("ok", 300, 200),
      span("lost", 200, 190, "Mixer"),
      span("ok", 190, 90),
      span("alarm", 90, 80, "Low air"),
      span("ok", 80, 0),
    ];
    expect(uptimeEvents(spans, now, 9).map((e) => `${e.text} ${e.detail}`.trim())).toEqual([
      "Alarms ended",
      "Alarm Low air",
      "PLC answers again",
      "PLC stopped answering Mixer",
      "Project running",
    ]);
  });

  test("says nothing about the state before time nobody watched", () => {
    const [last] = uptimeEvents([span("lost", 300, 200), span("ok", 100, 0)], now);
    expect(last.text).toBe("Project running");
  });

  test("leaves out what began more than a day ago", () => {
    expect(uptimeEvents([span("ok", 3000, 0)], now)).toEqual([]);
  });
});

test("times in words", () => {
  expect(duration(30_000)).toBe("less than a minute");
  expect(duration(minute)).toBe("1 minute");
  expect(duration(130 * minute)).toBe("2 hours");
  expect(duration(3 * DAY)).toBe("3 days");
  expect(since(now - 2 * 60 * minute, now)).toBe("10:00");
  expect(since(now - 2 * DAY, now)).toBe("28 Dec");
});
