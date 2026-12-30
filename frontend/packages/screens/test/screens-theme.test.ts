import assert from "node:assert/strict";
import { test } from "vitest";
import {
  darkTheme,
  readableOn,
  screenFontVars,
  themePreset,
  themePresets,
  themeVars,
} from "@uptimehmi/screens/layout/variants.ts";
import { defaultTheme, parseLayout, projectFonts } from "@uptimehmi/model/screens.ts";
import { page } from "@uptimehmi/model/testing.ts";

test("layouts carry a project font that is left out while it is Inter", () => {
  const plain = { pages: [page], components: [], template: null };
  assert.deepEqual(parseLayout(plain), plain);
  assert.deepEqual(parseLayout({ ...plain, font: "inter" }), plain);
  for (const font of projectFonts.slice(1))
    assert.deepEqual(parseLayout({ ...plain, font }), { ...plain, font });
  for (const font of ["", "Inter", "serif", null, 1]) {
    assert.throws(
      () => parseLayout({ ...plain, font }),
      /^Error: Project font must be inter, system, mono, condensed, roboto, plex, grotesk, barlow, jetbrains$/,
    );
  }
});

test("layouts carry a number font that is left out while it follows the project font", () => {
  const plain = { pages: [page], components: [], template: null };
  assert.deepEqual(parseLayout({ ...plain, valueFont: "theme" }), plain);
  for (const valueFont of projectFonts) {
    assert.deepEqual(parseLayout({ ...plain, font: "barlow", valueFont }), {
      ...plain,
      font: "barlow",
      valueFont,
    });
  }
  for (const valueFont of ["", "Theme", "serif", null, 1]) {
    assert.throws(
      () => parseLayout({ ...plain, valueFont }),
      /^Error: Number font must be theme, inter, system, mono, /,
    );
  }
  assert.deepEqual(screenFontVars({}), {});
  assert.deepEqual(screenFontVars({ font: "barlow", valueFont: "jetbrains" }), {
    "--screen-font": "var(--barlow)",
    "--screen-value-font": "var(--jetbrains)",
  });
  assert.deepEqual(screenFontVars({ font: "inter", valueFont: "mono" }), {
    "--screen-value-font": "var(--mono)",
  });
});

test("dark themes switch the stage to dark status colours; filled widgets pick legible text", () => {
  const dark = themePresets["Dark orange"];
  assert.equal(themePreset(dark), "Dark orange");
  assert.equal(darkTheme(dark), true);
  assert.equal(darkTheme(defaultTheme), false);
  assert.equal(darkTheme({ ...defaultTheme, background: "#f4f6f8" }), false);
  const vars = themeVars(dark);
  assert.equal(vars["--screen-bg"], "#111111");
  assert.equal(vars["--green"], "#4ad5ac");
  assert.match(vars["--muted"], /var\(--text\) 62%, var\(--panel\)/);
  assert.equal(themeVars({ ...defaultTheme, accent: "#f26b1d" })["--green"], undefined);
  assert.equal(readableOn("#e5534b"), "#ffffff");
  assert.equal(readableOn("#ffd84d"), "#111111");
  assert.equal(readableOn("#fff"), "#111111");
});

test("layouts carry a project theme that is left out while it is the default", () => {
  const plain = { pages: [page], components: [], template: null };
  assert.deepEqual(parseLayout({ ...plain, theme: defaultTheme }), plain);
  for (const theme of Object.values(themePresets).filter((t) => t !== defaultTheme)) {
    assert.deepEqual(parseLayout({ ...plain, theme }), { ...plain, theme });
  }
  const accentOnly = { ...defaultTheme, accent: "#b0602e" };
  assert.deepEqual(parseLayout({ ...plain, font: "mono", theme: accentOnly }), {
    ...plain,
    font: "mono",
    theme: accentOnly,
  });
  for (const [theme, message] of [
    [{ ...defaultTheme, accent: "red" }, /^Error: Theme colors must be empty or #rrggbb$/],
    [{ ...defaultTheme, surface: "#fff" }, /^Error: Theme colors must be empty or #rrggbb$/],
    [{ ...defaultTheme, text: null }, /^Error: Theme colors must be empty or #rrggbb$/],
    [{ ...defaultTheme, radius: 41 }, /^Error: Theme corner radius must be 0–40 pixels$/],
    [{ ...defaultTheme, radius: 2.5 }, /^Error: Theme corner radius must be 0–40 pixels$/],
    [{ accent: "" }, /fields/],
    [{ ...defaultTheme, shadow: true }, /fields/],
    [null, /fields/],
  ] as const)
    assert.throws(() => parseLayout({ ...plain, theme }), message);
});

test("the project theme travels as colour tokens on the stage; the default sets none", () => {
  assert.deepEqual(themeVars(undefined), {});
  assert.deepEqual(themeVars(defaultTheme), {});
  assert.deepEqual(themeVars({ ...defaultTheme, accent: "#b0602e" }), {
    "--accent": "#b0602e",
    "--primary": "#b0602e",
    "--primary-hover": "color-mix(in srgb, #b0602e 85%, #000)",
    "--soft": "color-mix(in srgb, var(--accent) 10%, var(--panel))",
  });
  const warm = themeVars(themePresets.Warm);
  assert.equal(warm["--screen-bg"], themePresets.Warm.background);
  assert.equal(warm["--panel"], themePresets.Warm.surface);
  assert.equal(warm["--theme-radius"], "14px");
  assert.equal(themePreset(themePresets.Slate), "Slate");
  assert.equal(themePreset({ ...themePresets.Slate, radius: 9 }), undefined);
  assert.equal(themePreset(), "Default");
});
