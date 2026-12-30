// Screen languages match the app's language picker (apps/hmi/src/i18n.ts).
export const screenLanguages = ["en", "fr"] as const;
export type ScreenLanguage = (typeof screenLanguages)[number];
export const translationLimits = { entries: 2000, text: 500 } as const;
// Keyed by the source text, so a label used on many screens is translated once.
export type Translations = {
  languages: ScreenLanguage[];
  texts: Record<string, Partial<Record<ScreenLanguage, string>>>;
};
export type Translate = (text: string) => string;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === "object" && !Array.isArray(value);

const printable = (value: string) =>
  value.length <= translationLimits.text && !/\p{Cc}/u.test(value);

// Empty translations are dropped and a block without languages is left out of the layout.
export function parseTranslations(value: unknown): Translations | null {
  if (value === null || value === undefined) return null;
  if (
    !isRecord(value) ||
    Object.keys(value).length !== 2 ||
    !Object.hasOwn(value, "languages") ||
    !Object.hasOwn(value, "texts")
  ) {
    throw new Error("Expected fields: languages, texts");
  }
  const { languages, texts } = value;
  if (
    !Array.isArray(languages) ||
    new Set(languages).size !== languages.length ||
    !languages.every((lang) => (screenLanguages as readonly unknown[]).includes(lang))
  ) {
    throw new Error(
      `Translation languages must be distinct codes from: ${screenLanguages.join(", ")}`,
    );
  }
  if (!isRecord(texts)) throw new Error("Translation texts must be an object");
  const entries = Object.entries(texts);
  if (entries.length > translationLimits.entries) {
    throw new Error(`Use up to ${translationLimits.entries} translated texts`);
  }
  const kept: Array<[string, Partial<Record<ScreenLanguage, string>>]> = [];
  for (const [source, row] of entries) {
    if (!source.trim() || source !== source.trim() || !printable(source)) {
      throw new Error(
        `Translated texts must be 1–${translationLimits.text} printable characters without outer spaces`,
      );
    }
    if (!isRecord(row)) throw new Error(`Translations of "${source}" must be an object`);
    const words: Array<[string, string]> = [];
    for (const [lang, word] of Object.entries(row)) {
      if (!languages.includes(lang))
        throw new Error(`Translations of "${source}" use a language that is not enabled: ${lang}`);
      if (typeof word !== "string" || !printable(word)) {
        throw new Error(
          `Translations of "${source}" must be up to ${translationLimits.text} printable characters`,
        );
      }
      if (word.trim()) words.push([lang, word.trim()]);
    }
    if (words.length) kept.push([source, Object.fromEntries(words)]);
  }
  return languages.length
    ? { languages: languages as ScreenLanguage[], texts: Object.fromEntries(kept) }
    : null;
}

// Falls back to the source text wherever the language has no translation.
export function screenTranslator(
  translations: Translations | null | undefined,
  lang: string,
): Translate {
  const texts = translations?.languages.includes(lang as ScreenLanguage)
    ? translations.texts
    : null;
  if (!texts) return (text) => text;
  return (text) => (Object.hasOwn(texts, text) && texts[text][lang as ScreenLanguage]) || text;
}
