import { createContext, useContext } from "react";
import type { Layout, Widget } from "@uptimehmi/model/screens.ts";
import {
  screenLanguages,
  translationLimits,
  type ScreenLanguage,
  type Translate,
  type Translations,
} from "@uptimehmi/model/translations.ts";
import type { ValueMap } from "./valueMaps.ts";

// Widget fields an operator reads, wherever they sit in a widget (style, chart bars, option lists of newer kinds).
// `name` is left out on purpose: inside widgets it names internal things like parameters.
const textKeys = new Set(["label", "onText", "offText", "caption", "placeholder", "title"]);

const isRecord = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === "object" && !Array.isArray(value);

function walkTexts(value: unknown, found: (text: string) => void) {
  if (Array.isArray(value)) value.forEach((item) => walkTexts(item, found));
  else if (isRecord(value)) {
    for (const [key, item] of Object.entries(value)) {
      if (typeof item === "string") {
        if (textKeys.has(key) && item.trim()) found(item.trim());
      } else walkTexts(item, found);
    }
  }
}

/** Every translatable text on the project's screens, in screen order, each once. */
export function screenTexts(layout: Layout, valueMaps: ValueMap[] = []): string[] {
  const texts = new Set<string>();
  const add = (text: string) => texts.add(text);
  const bodies = [
    ...layout.pages,
    ...(layout.template ? [layout.template] : []),
    ...layout.components,
  ];
  for (const page of layout.pages) if (page.name.trim()) add(page.name.trim());
  for (const body of bodies) {
    for (const widget of body.widgets) {
      walkTexts(widget, add);
      const map = widget.style?.valueMap && valueMaps.find((m) => m.id === widget.style?.valueMap);
      if (map) for (const entry of map.entries) if (entry.text.trim()) add(entry.text.trim());
    }
  }
  return [...texts];
}

// Returns the same object when nothing changes, so renderers keyed on widget identity do not re-run.
function translated<T>(value: T, tr: Translate): T {
  if (Array.isArray(value)) {
    const next = value.map((item) => translated(item, tr));
    return next.some((item, i) => item !== value[i]) ? (next as T) : value;
  }
  if (!isRecord(value)) return value;
  let next: Record<string, unknown> | null = null;
  for (const [key, item] of Object.entries(value)) {
    const out =
      typeof item === "string" ? (textKeys.has(key) ? tr(item) : item) : translated(item, tr);
    if (out !== item) (next ??= { ...value })[key] = out;
  }
  return (next ?? value) as T;
}

export function translateWidget(widget: Widget, tr: Translate): Widget {
  return translated(widget, tr);
}

const identity: Translate = (text) => text;
export const ScreenText = createContext<{ lang: string; tr: Translate }>({
  lang: "en",
  tr: identity,
});
/** Translates operator-authored screen text into the panel's language, falling back to the source text. */
export const useScreenText = () => useContext(ScreenText).tr;
export const useScreenLang = () => useContext(ScreenText).lang;

// --- CSV: UTF-8, header `source,<lang>...`, RFC 4180 quoting --------------------------------------

const cell = (value: string) =>
  /[",\r\n]|^\s|\s$/.test(value) ? `"${value.replaceAll('"', '""')}"` : value;

export function translationCsv(sources: string[], translations: Translations | undefined): string {
  const languages = translations?.languages ?? [];
  const rows = [
    ["source", ...languages],
    ...sources.map((source) => [
      source,
      ...languages.map((lang) => translations?.texts[source]?.[lang] ?? ""),
    ]),
  ];
  return rows.map((row) => row.map(cell).join(",")).join("\r\n") + "\r\n";
}

function csvRows(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let value = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') {
        value += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else value += ch;
    } else if (ch === '"' && !value) quoted = true;
    else if (ch === ",") {
      row.push(value);
      value = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      rows.push([...row, value]);
      row = [];
      value = "";
    } else value += ch;
  }
  if (value || row.length) rows.push([...row, value]);
  return rows;
}

export type CsvImport = {
  languages: ScreenLanguage[];
  texts: Record<string, Partial<Record<ScreenLanguage, string>>>;
  errors: string[];
};

const printable = (value: string) =>
  value.length <= translationLimits.text && !/\p{Cc}/u.test(value);

/** Reads a translation CSV. Bad rows are reported and skipped; a bad header rejects the whole file. */
export function parseTranslationCsv(text: string, known: ReadonlySet<string>): CsvImport {
  const [header, ...rows] = csvRows(text.replace(/^\uFEFF/, ""));
  const names = header?.map((name) => name.trim().toLowerCase()) ?? [];
  const languages = names.slice(1) as ScreenLanguage[];
  if (
    names[0] !== "source" ||
    !languages.length ||
    new Set(languages).size !== languages.length ||
    !languages.every((lang) => screenLanguages.includes(lang))
  ) {
    return {
      languages: [],
      texts: {},
      errors: [
        `The first row must be "source" followed by language codes from: ${screenLanguages.join(", ")}`,
      ],
    };
  }
  const texts = new Map<string, Partial<Record<ScreenLanguage, string>>>();
  const errors: string[] = [];
  rows.forEach((cells, i) => {
    const line = i + 2;
    if (cells.every((c) => !c.trim())) return;
    const source = cells[0].trim();
    if (cells.length !== names.length)
      errors.push(`Row ${line}: expected ${names.length} columns, found ${cells.length}`);
    else if (!source || !printable(source))
      errors.push(`Row ${line}: the source text is empty or too long`);
    else if (texts.has(source)) errors.push(`Row ${line}: "${source}" is listed twice`);
    else if (!known.has(source)) errors.push(`Row ${line}: "${source}" is not used on any screen`);
    else if (!cells.slice(1).every(printable)) {
      errors.push(
        `Row ${line}: translations must be up to ${translationLimits.text} printable characters`,
      );
    } else
      texts.set(
        source,
        Object.fromEntries(languages.map((lang, k) => [lang, cells[k + 1].trim()])),
      );
  });
  return { languages, texts: Object.fromEntries(texts), errors };
}

/** Imported cells replace the current ones, so an empty cell clears that translation. */
export function mergeTranslations(
  current: Translations | undefined,
  imported: CsvImport,
): Translations {
  const languages = [...(current?.languages ?? [])];
  for (const lang of imported.languages) if (!languages.includes(lang)) languages.push(lang);
  const texts = new Map(Object.entries(current?.texts ?? {}));
  for (const [source, row] of Object.entries(imported.texts)) {
    const next = { ...texts.get(source), ...row };
    for (const lang of Object.keys(next) as ScreenLanguage[]) if (!next[lang]) delete next[lang];
    if (Object.keys(next).length) texts.set(source, next);
    else texts.delete(source);
  }
  return { languages, texts: Object.fromEntries(texts) };
}

/** Sets one translation; an empty value removes it. */
export function setTranslation(
  current: Translations,
  source: string,
  lang: ScreenLanguage,
  value: string,
): Translations {
  return mergeTranslations(current, {
    languages: [],
    texts: { [source]: { [lang]: value } },
    errors: [],
  });
}
