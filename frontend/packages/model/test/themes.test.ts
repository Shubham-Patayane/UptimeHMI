import { expect, test } from "vitest";
import { hardToRead, parseThemes, themeId, type AppTheme } from "../src/themes.ts";
import { themeCases } from "./vectors.ts";

const vectors = themeCases() as Array<{ why: string; themes: AppTheme[]; ok: boolean }>;

test.each(vectors)("themes, like the station: $why", ({ themes, ok }) => {
  if (ok) expect(parseThemes(themes)).toEqual(themes);
  else expect(() => parseThemes(themes)).toThrow();
});

test("a new theme gets a free, valid id from its name", () => {
  expect(themeId("Night shift", [])).toBe("night-shift");
  expect(themeId("Night shift", ["night-shift", "night-shift-2"])).toBe("night-shift-3");
  expect(themeId("2nd line", [])).toBe("nd-line");
  expect(themeId("夜勤", [])).toBe("theme");
});

test("names colour pairs that are hard to read, and skips one still being typed", () => {
  const { colors } = vectors.find((v) => v.why === "one theme")!.themes[0];
  expect(hardToRead(colors)).toEqual([]);
  expect(hardToRead({ ...colors, text: colors.panel }).map((p) => p.back)).toEqual(["panel", "bg"]);
  expect(hardToRead({ ...colors, text: "#12" })).toEqual([]);
});
