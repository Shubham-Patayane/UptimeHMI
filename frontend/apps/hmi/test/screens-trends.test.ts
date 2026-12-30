import assert from "node:assert/strict";
import { test } from "vitest";
import { tracePath } from "@uptimehmi/screens/trends/trendMath.ts";
import { trendReading, trendWindow, type TrendFeed } from "@uptimehmi/screens/layout/trend.ts";
import type { Sample } from "@uptimehmi/model/records.ts";
import { parseLayout } from "@uptimehmi/model/screens.ts";
import { tags } from "@uptimehmi/model/tags.ts";
import { widget, withWidgets } from "@uptimehmi/model/testing.ts";
import { flow, mapped } from "./mappedFlow.ts";

const trend = {
  id: "plot",
  kind: "trend",
  tag: "flow",
  label: "Inlet flow",
  layer: "process",
  x: 20,
  y: 580,
  w: 1240,
  h: 200,
  minutes: 5,
};

test("legacy widgets keep their shape; only numeric trends accept a bounded window", () => {
  assert.deepEqual(parseLayout(withWidgets(widget)), withWidgets(widget));
  for (const minutes of [1, 5, 15, 60]) {
    const input = withWidgets({ ...trend, minutes, tag: "target" });
    assert.deepEqual(parseLayout(input), input);
  }
  for (const minutes of [0, 1.5, -1, 61, "5", NaN, Infinity, undefined, null]) {
    assert.throws(() => parseLayout(withWidgets({ ...trend, minutes })), /window/);
  }
  assert.throws(() => parseLayout(withWidgets({ ...widget, kind: "trend" })), /minutes/);
  assert.throws(() => parseLayout(withWidgets({ ...widget, minutes: 5 })), /fields/);
  assert.throws(() => parseLayout(withWidgets({ ...trend, writable: true })), /fields/);
  assert.throws(() => parseLayout(withWidgets({ ...trend, tag: "pump" })), /binding/);
  const input = withWidgets({ ...trend, tag: mapped.id });
  assert.deepEqual(parseLayout(input, [...tags, mapped]), input);
  assert.throws(() => parseLayout(input, [...tags, { ...mapped, type: "boolean" }]), /binding/);
  assert.throws(() => parseLayout(input), /binding/);
});

test("station time bounds the graph; gaps, invalid samples and stale tails are not interpolated", () => {
  const rows: Sample[] = [
    { at: 9999, values: { flow: -1 } },
    { at: 11000, values: { flow: 0 } },
    { at: 12000, values: { flow: 1 } },
    { at: 13000, values: { ua_flow: 33 } },
    { at: 14000, values: { flow: 2 } },
    { at: 15000, values: { flow: false } },
    { at: 16000, values: { flow: NaN } },
    { at: 17000, values: { flow: 3 } },
    { at: 65000, values: { flow: 4 } },
    { at: 71000, values: { flow: 5 } },
  ];
  const { samples, data, last, stale } = trendWindow(rows, flow, 70000, 1);
  assert.equal(samples[0].at, 10000);
  assert.equal(samples.at(-1)?.at, 70000);
  assert.deepEqual(data.points, [null, 0, 1, null, 2, null, null, 3, 4, null]);
  assert.equal(tracePath(samples, data.points, 6, 0).match(/M/g)?.length, 4);
  assert.equal(last, 65000);
  assert.equal(stale, true);
  const next = trendWindow(rows, flow, 71000, 1);
  assert.deepEqual(next.data.values, [0, 1, 2, 3, 4, 5]);
  assert.equal(next.stale, false);
  assert.equal(trendWindow(rows, flow, 140000, 1).last, undefined);
  assert.deepEqual(trendWindow(rows, mapped, 70000, 1).data.values, [33]);
});

test("current readings distinguish missing, stale and disconnected without falling back to history", () => {
  const feed: TrendFeed = {
    history: [{ at: 9500, values: { ua_flow: 9 } }],
    at: 10000,
    online: true,
    status: { state: "online", message: "Connected", lastRead: 9500, faults: {} },
  };
  assert.equal(trendReading(mapped, 0, feed), 0);
  for (const bad of [undefined, false, NaN, Infinity]) {
    assert.equal(trendReading(mapped, bad, feed), "Missing reading");
  }
  feed.status.faults[mapped.id] = "Bad quality";
  assert.equal(trendReading(mapped, 7, feed), "Missing reading");
  feed.status.faults = {};
  feed.status.lastRead = 6000;
  assert.equal(trendReading(mapped, 7, feed), "Stale reading");
  feed.status = { state: "retrying", message: "Read overdue", lastRead: null, faults: {} };
  assert.equal(trendReading(mapped, undefined, feed), "Stale reading");
  feed.status.state = "off";
  assert.equal(trendReading(mapped, 7, feed), "OPC UA disconnected");
  assert.equal(trendReading(flow, 7, feed), 7);
  feed.online = false;
  assert.equal(trendReading(flow, 7, feed), "Station disconnected");
});
