// Cases shared with the station: one good example, and what each case changes in it.
// backend/tests/station/vectors.py reads the same files the same way.
import { readFileSync } from "node:fs";

type Json = Record<string, unknown>;
type LayoutCase = { why: string; input: unknown; output?: unknown; error?: string };
type LayoutFile = {
  style: Json;
  layout: Json & { pages: Array<Json & { widgets: Json[] }> };
  cases: Array<{ why: string; input?: unknown; change?: Json; adds?: Json; error?: string }>;
};
type ThemeFile = {
  theme: Json;
  cases: Array<{ why: string; themes: Json[] | Json; ok: boolean }>;
};

const read = (name: string) =>
  JSON.parse(
    readFileSync(new URL(`../../../../contracts/vectors/${name}`, import.meta.url), "utf8"),
  ) as unknown;

/** A copy of base with each dotted path set to its value; null takes the key out. */
export function changed(base: Json, changes: Json): Json {
  const result = structuredClone(base);
  for (const [path, value] of Object.entries(changes)) {
    const parents = path.split(".");
    const last = parents.pop()!;
    const target = parents.reduce((at, key) => at[key] as Json, result);
    if (value === null) delete target[last];
    else target[last] = value;
  }
  return result;
}

/** Every case with its full `input`, and the `output` or `error` it must give. */
export function layoutCases(): LayoutCase[] {
  const { style, layout, cases } = read("layout-vectors.json") as LayoutFile;
  const pages = layout.pages.map((page) => ({
    ...page,
    widgets: page.widgets.map((widget) => ({ ...widget, style })),
  }));
  return cases.map(({ why, change, adds, error, ...rest }) => {
    const input = "input" in rest ? rest.input : changed({ ...layout, pages }, change!);
    return error === undefined
      ? { why, input, output: { ...(input as Json), ...adds } }
      : { why, input, error };
  });
}

/** Every case with its full `themes`, and whether they are `ok`. */
export function themeCases() {
  const { theme, cases } = read("theme-vectors.json") as ThemeFile;
  return cases.map(({ why, themes, ok }) => ({
    why,
    ok,
    themes: Array.isArray(themes) ? themes.map((changes) => changed(theme, changes)) : themes,
  }));
}
