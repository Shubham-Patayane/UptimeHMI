import { globSync, readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { hardToRead, parseTheme } from "@uptimehmi/model/themes.ts";
import { themeRule } from "../src/themes.ts";

const folder = new URL("../../../themes/", import.meta.url);
const files = globSync("*.json", { cwd: folder });
const read = (name: string) => JSON.parse(readFileSync(new URL(name, folder), "utf8"));

test.each(files)("%s is complete and readable", (name) => {
  expect(hardToRead(parseTheme(read(name)).colors)).toEqual([]);
});

test("a theme file with mistakes names each one", () => {
  expect(() =>
    parseTheme({ name: "", scheme: "blue", colors: { panel: "red", glow: "#000000" } }),
  ).toThrow(/name is missing.*scheme must be.*colors\.panel must be.*colors\.glow is not/);
});

test("a theme becomes one CSS rule", () => {
  const rule = themeRule("night", parseTheme(read("_template.json")));
  expect(rule).toMatch(
    /^:root\[data-theme="night"\] \{ --panel: #22272d;.*color-scheme: dark; \}$/,
  );
});
