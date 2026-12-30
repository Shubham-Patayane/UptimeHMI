import { describe, expect, test } from "vitest";
import { parseSharedTags, parseShares, sharedSignals } from "../src/sharedTags.ts";

const signal = { id: "sh_line1_level", unit: "%", type: "number", min: 0, max: 100 };
const taken = { ...signal, label: " Line 1 level ", project: "line-1", source: "level" };

describe("tags of other projects", () => {
  test("are read-only signals", () => {
    expect(sharedSignals(parseSharedTags([taken]))).toEqual([
      { ...signal, label: "Line 1 level", writable: false },
    ]);
  });

  test.each([
    [{ id: "level" }],
    [{ project: "../x" }],
    [{ project: 5 }],
    [{ source: "sh_other" }],
    [{ min: 5, max: 5 }],
    [{ label: "" }],
  ])("refuse %o", (wrong) => {
    expect(() => parseSharedTags([{ ...taken, ...wrong }])).toThrow();
  });

  test("need unique IDs", () => {
    expect(() => parseSharedTags([taken, taken])).toThrow("unique");
  });
});

describe("what a project shares", () => {
  const own = [{ id: "level" }];
  test("ends with the tag, and names each project once", () => {
    const shares = [
      { tag: "ua_gone", with: "all" },
      { tag: "level", with: ["b", "b"] },
    ];
    expect(parseShares(shares, own)).toEqual([{ tag: "level", with: ["b"] }]);
  });
  test("needs at least one project, and each tag once", () => {
    expect(() => parseShares([{ tag: "level", with: [] }], own)).toThrow("Choose the projects");
    const twice = { tag: "level", with: "all" };
    expect(() => parseShares([twice, twice], own)).toThrow("once");
  });
});
