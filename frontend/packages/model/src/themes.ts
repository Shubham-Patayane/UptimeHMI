import { appThemeColors, limits } from "./layoutSchema.ts";

export { appThemeColors };
export type ThemeColor = (typeof appThemeColors)[number];
export type ThemeColors = Record<ThemeColor, string>;

/** What a theme file holds, in frontend/themes or exported from the Project page. */
export type ThemeFile = { name: string; scheme: "light" | "dark"; colors: ThemeColors };
/** A theme saved with a project, so every panel offers it. */
export type AppTheme = ThemeFile & { id: string };

export const themeIdPattern = /^[a-z][a-z0-9-]{0,31}$/;
const hexColor = /^#[0-9a-f]{6}$/i;

/** Checks one theme file. Throws with every problem named, so the author can fix them together. */
export function parseTheme(raw: unknown): ThemeFile {
  const file = (raw && typeof raw === "object" ? raw : {}) as Partial<ThemeFile>;
  const colors = (file.colors ?? {}) as Record<string, unknown>;
  const { name } = file;
  const problems = [
    ...(typeof name === "string" && name.trim() ? [] : ["name is missing"]),
    ...(typeof name === "string" && (name.length > limits.name || /\p{Cc}/u.test(name))
      ? [`name must contain 1–${limits.name} printable characters`]
      : []),
    ...(file.scheme === "light" || file.scheme === "dark" ? [] : ["scheme must be light or dark"]),
    ...appThemeColors
      .filter((key) => typeof colors[key] !== "string" || !hexColor.test(colors[key]))
      .map((key) => `colors.${key} must be a colour such as #1f8fb0`),
    ...Object.keys(colors)
      .filter((key) => !(appThemeColors as readonly string[]).includes(key))
      .map((key) => `colors.${key} is not a theme colour`),
  ];
  if (problems.length) throw new Error(problems.join("; "));
  return {
    name: name!.trim(),
    scheme: file.scheme!,
    colors: Object.fromEntries(appThemeColors.map((key) => [key, colors[key]])) as ThemeColors,
  };
}

/** Checks the themes of a project. */
export function parseThemes(raw: unknown): AppTheme[] {
  if (!Array.isArray(raw) || raw.length > limits.appThemes)
    throw new Error(`Expected up to ${limits.appThemes} themes`);
  const themes = raw.map((item: unknown): AppTheme => {
    const id = (item as Partial<AppTheme> | null)?.id;
    if (typeof id !== "string" || !themeIdPattern.test(id))
      throw new Error("A theme needs a lower-case id");
    return { id, ...parseTheme(item) };
  });
  for (const key of ["id", "name"] as const)
    if (new Set(themes.map((theme) => theme[key].toLowerCase())).size !== themes.length)
      throw new Error(`Theme ${key}s must be unique`);
  return themes;
}

/** An id for a new theme, from its name. */
export function themeId(name: string, taken: readonly string[]): string {
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^[^a-z]+|-+$/g, "")
    .slice(0, 28)
    .replace(/-+$/, "");
  const base = slug || "theme";
  let id = base;
  for (let n = 2; taken.includes(id); n++) id = `${base}-${n}`;
  return id;
}

/** WCAG contrast ratio of two #rrggbb colours, from 1 to 21. */
export function contrast(a: string, b: string): number {
  const light = (hex: string) =>
    [1, 3, 5]
      .map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
      .map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
      .reduce((sum, c, i) => sum + c * [0.2126, 0.7152, 0.0722][i], 0);
  const [high, low] = [light(a), light(b)].sort((x, y) => y - x);
  return (high + 0.05) / (low + 0.05);
}

/** Colours read on top of another, and the least contrast each needs. */
const pairs: Array<[front: ThemeColor, back: ThemeColor, least: number]> = [
  ["text", "panel", 4.5],
  ["text", "bg", 4.5],
  ["muted", "panel", 4.5],
  ["on-primary", "primary", 4.5],
  ["rail-text", "rail", 4.5],
  ["accent", "panel", 3],
  ["green", "panel", 3],
  ["red", "panel", 3],
];

/** The pairs that are hard to read. Skips colours still being typed. */
export function hardToRead(colors: ThemeColors) {
  return pairs
    .filter(([front, back]) => hexColor.test(colors[front]) && hexColor.test(colors[back]))
    .map(([front, back, least]) => ({
      front,
      back,
      least,
      ratio: contrast(colors[front], colors[back]),
    }))
    .filter(({ ratio, least }) => ratio < least);
}
