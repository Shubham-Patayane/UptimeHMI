import assert from "node:assert/strict";
import { test } from "vitest";
import {
  clampSpan,
  covers,
  dragSpan,
  firstIndex,
  formatValue,
  latest,
  minSpan,
  nextSlot,
  normalise,
  panSpan,
  penLimit,
  penPath,
  penSeries,
  sliceSamples,
  ticks,
  timeAt,
  valueAt,
  xFraction,
  yFraction,
  yRange,
  zoomAround,
} from "@uptimehmi/screens/trends/trendMath.ts";
import type { Sample } from "@uptimehmi/model/records.ts";
import { tags, type Tag } from "@uptimehmi/model/tags.ts";

const bounds = { from: 0, to: 60000 };
const level = tags.find((t) => t.id === "level")!;
const pressure = tags.find((t) => t.id === "pressure")!;
const pump = tags.find((t) => t.id === "pump")!;
const rows: Sample[] = Array.from({ length: 11 }, (_, i) => ({
  at: i * 1000,
  values: { level: i * 10, pressure: i % 2 ? 3 : Number.NaN, pump: i > 5 },
}));

test("the first index search finds boundaries on sorted data and handles empty input", () => {
  const times = [0, 10, 10, 20];
  assert.equal(
    firstIndex(times.length, (i) => times[i] >= 10),
    1,
  );
  assert.equal(
    firstIndex(times.length, (i) => times[i] > 10),
    3,
  );
  assert.equal(
    firstIndex(times.length, (i) => times[i] >= 99),
    4,
  );
  assert.equal(
    firstIndex(times.length, (i) => times[i] >= -1),
    0,
  );
  assert.equal(
    firstIndex(0, () => true),
    0,
  );
});

test("a zoom window stays inside the data, keeps its width and never shrinks below the minimum", () => {
  assert.deepEqual(clampSpan({ from: 10000, to: 20000 }, bounds), { from: 10000, to: 20000 });
  assert.deepEqual(
    clampSpan({ from: -5000, to: 5000 }, bounds),
    { from: 0, to: 10000 },
    "slid back in at the start",
  );
  assert.deepEqual(
    clampSpan({ from: 55000, to: 70000 }, bounds),
    { from: 45000, to: 60000 },
    "slid back in at the end",
  );
  assert.deepEqual(
    clampSpan({ from: 30000, to: 30500 }, bounds),
    { from: 27750, to: 32750 },
    "widened about its centre",
  );
  assert.deepEqual(clampSpan({ from: -1e6, to: 1e6 }, bounds), bounds, "never wider than the data");
  assert.deepEqual(
    clampSpan({ from: 0, to: 1 }, { from: 0, to: 3000 }),
    { from: 0, to: 3000 },
    "short data shows whole",
  );
  assert.equal(minSpan, 5000);
});

test("covers tells a full view apart from a zoomed one", () => {
  assert.equal(covers(bounds, bounds), true);
  assert.equal(covers({ from: -1, to: 60001 }, bounds), true);
  assert.equal(covers({ from: 1, to: 60000 }, bounds), false);
});

test("cursor fractions map to times and back, clamped to the chart", () => {
  const span = { from: 10000, to: 20000 };
  assert.equal(timeAt(span, 0.25), 12500);
  assert.equal(timeAt(span, -1), 10000);
  assert.equal(timeAt(span, 2), 20000);
  assert.equal(xFraction(span, 15000), 0.5);
  assert.equal(xFraction({ from: 5, to: 5 }, 5), 0);
  assert.equal(yFraction({ top: 10, bottom: 0 }, 7.5), 0.25);
  assert.equal(yFraction({ top: 1, bottom: 1 }, 1), 0.5);
});

test("wheel zoom keeps the time under the cursor in place", () => {
  const span = { from: 0, to: 60000 };
  const zoomed = zoomAround(span, bounds, 15000, 0.5);
  assert.deepEqual(zoomed, { from: 7500, to: 37500 });
  assert.equal(xFraction(zoomed, 15000), xFraction(span, 15000));
  assert.deepEqual(zoomAround(zoomed, bounds, 15000, 4), bounds, "zooming out stops at the data");
  const tight = zoomAround({ from: 0, to: 6000 }, bounds, 3000, 0.1);
  assert.equal(tight.to - tight.from, minSpan, "zooming in stops at the minimum width");
  assert.deepEqual(
    zoomAround({ from: 50000, to: 60000 }, bounds, 59000, 2),
    { from: 40000, to: 60000 },
    "clamped at the end",
  );
});

test("panning shifts by a fraction of the view and stops at the edges", () => {
  const span = { from: 20000, to: 30000 };
  assert.deepEqual(panSpan(span, bounds, 0.5), { from: 25000, to: 35000 });
  assert.deepEqual(panSpan(span, bounds, -0.5), { from: 15000, to: 25000 });
  assert.deepEqual(panSpan(span, bounds, -10), { from: 0, to: 10000 });
  assert.deepEqual(panSpan(span, bounds, 10), { from: 50000, to: 60000 });
});

test("a drag selection becomes an ordered, clamped window in either direction", () => {
  assert.deepEqual(dragSpan(40000, 10000, bounds), { from: 10000, to: 40000 });
  assert.deepEqual(dragSpan(10000, 40000, bounds), { from: 10000, to: 40000 });
  assert.deepEqual(
    dragSpan(59000, 70000, bounds),
    { from: 49000, to: 60000 },
    "width kept, slid back inside",
  );
  assert.deepEqual(
    dragSpan(30000, 30100, bounds),
    { from: 27550, to: 32550 },
    "tiny drags widen to the minimum",
  );
});

test("slicing keeps samples in view plus one either side so lines reach the edges", () => {
  const at = (list: Sample[]) => list.map((s) => s.at);
  assert.deepEqual(
    at(sliceSamples(rows, { from: 2500, to: 5500 })),
    [2000, 3000, 4000, 5000, 6000],
  );
  assert.deepEqual(
    at(sliceSamples(rows, { from: 3000, to: 5000 })),
    [2000, 3000, 4000, 5000, 6000],
    "exact edges",
  );
  assert.deepEqual(at(sliceSamples(rows, { from: 0, to: 10000 })), at(rows));
  assert.deepEqual(
    at(sliceSamples(rows, { from: 20000, to: 30000 })),
    [10000],
    "only the last reading before the view",
  );
  assert.deepEqual(sliceSamples([], bounds), []);
});

test("multi-pen series share one time axis and keep gaps per tag", () => {
  const { times, pens } = penSeries(rows, [level, pressure, pump], { from: 2500, to: 4500 });
  assert.deepEqual(times, [2000, 3000, 4000, 5000]);
  assert.deepEqual(
    pens.map((p) => p.tag.id),
    ["level", "pressure", "pump"],
  );
  assert.deepEqual(pens[0].points, [20, 30, 40, 50]);
  assert.deepEqual(pens[1].points, [null, 3, null, 3], "NaN readings become gaps");
  assert.deepEqual(pens[2].points, [0, 0, 0, 0], "booleans read as 0/1");
});

test("cursor values interpolate between contiguous readings and fall back to the nearest one", () => {
  const times = [0, 1000, 2000, 3000, 10000];
  const points = [0, 10, null, 30, 100];
  assert.equal(valueAt(times, points, 250), 2.5);
  assert.equal(valueAt(times, points, 1000), 10);
  assert.equal(valueAt(times, points, 1400), 10, "nearest reading beside a gap");
  assert.equal(valueAt(times, points, 2600), 30);
  assert.equal(valueAt(times, points, 6500), null, "too far from any reading across a long gap");
  assert.equal(valueAt(times, points, 9000), 100);
  assert.equal(valueAt(times, points, -1000), 0, "just before the first reading");
  assert.equal(valueAt(times, points, -5000), null);
  assert.equal(valueAt([], [], 0), null);
  assert.equal(valueAt([5, 5], [1, 2], 5), 1, "duplicate timestamps resolve to the first reading");
});

test("the latest value skips trailing gaps", () => {
  assert.equal(latest([1, 2, null]), 2);
  assert.equal(latest([null, null]), null);
  assert.equal(latest([]), null);
});

test("normalising maps each tag onto its own display range", () => {
  assert.deepEqual(normalise([0, 3, 6, null, 7.5], pressure), [0, 50, 100, null, 125]);
  assert.deepEqual(normalise([50], level), [50]);
  const flat: Tag = { ...level, min: 5, max: 5 };
  assert.deepEqual(normalise([5], flat), [5], "an empty range leaves values alone");
});

test("the Y range spans every active pen with padding and copes with flat or empty data", () => {
  assert.deepEqual(
    yRange([
      [0, 10],
      [null, 20],
    ]),
    { top: 22, bottom: -2 },
  );
  assert.deepEqual(yRange([[0, 10]], 0), { top: 10, bottom: 0 });
  assert.deepEqual(yRange([[100, 100]]), { top: 105, bottom: 95 }, "flat lines still get height");
  assert.deepEqual(yRange([[0]]), { top: 0.5, bottom: -0.5 });
  assert.deepEqual(
    yRange([[Number.NaN, Infinity, 4]], 0),
    { top: 4.5, bottom: 3.5 },
    "non-finite readings ignored",
  );
  assert.equal(yRange([[null], []]), null);
  assert.equal(yRange([]), null);
});

test("axis ticks run from top to bottom in even steps", () => {
  assert.deepEqual(ticks({ top: 100, bottom: 0 }), [100, 75, 50, 25, 0]);
  assert.deepEqual(ticks({ top: 4, bottom: 2 }, 3), [4, 3, 2]);
});

test("pen paths are placed on the zoom window and break across gaps", () => {
  const span = { from: 0, to: 2000 };
  const range = { top: 10, bottom: 0 };
  assert.equal(
    penPath([0, 1000, 2000], [10, 5, 0], span, range),
    "M0.0,0.0l0,0L500.0,90.0L1000.0,180.0",
  );
  assert.equal(
    penPath([0, 1000, 2000], [10, null, 0], span, range),
    "M0.0,0.0l0,0M1000.0,180.0l0,0",
  );
  assert.equal(
    penPath([0, 1000, 5000], [10, 5, 0], { from: 0, to: 5000 }, range).match(/M/g)?.length,
    2,
    "samples further apart than the gap threshold start a new segment",
  );
  assert.equal(
    penPath([-1000, 1000], [0, 10], span, range, 100, 10),
    "M-50.0,10.0l0,0L50.0,0.0",
    "edge samples overshoot",
  );
});

test("pen colour slots fill the lowest free slot and run out at the limit", () => {
  assert.equal(nextSlot([]), 0);
  assert.equal(nextSlot([0, 2]), 1);
  assert.equal(nextSlot([1, 2]), 0);
  assert.equal(nextSlot(Array.from({ length: penLimit }, (_, i) => i)), -1);
});

test("values are formatted with precision that suits their size", () => {
  assert.equal(formatValue(3.14159), "3.14");
  assert.equal(formatValue(-12), "-12.00");
  assert.equal(formatValue(123.456), "123.5");
});
