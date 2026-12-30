import { useMemo, useState } from "react";
import { FileButton } from "../../components/FileButton.tsx";
import { Download, X } from "lucide-react";
import type { Layout } from "@uptimehmi/model/screens.ts";
import {
  screenLanguages,
  translationLimits,
  type ScreenLanguage,
  type Translations,
} from "@uptimehmi/model/translations.ts";
import { Empty } from "../../components/Empty.tsx";
import { languages as languageNames } from "../../i18n.ts";
import {
  mergeTranslations,
  parseTranslationCsv,
  screenTexts,
  setTranslation,
  translationCsv,
} from "@uptimehmi/screens/layout/translations.ts";
import { loadValueMaps } from "@uptimehmi/screens/layout/valueMaps.ts";

const empty: Translations = { languages: [], texts: {} };

function download(text: string) {
  const url = URL.createObjectURL(new Blob(["\uFEFF", text], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = "screen-translations.csv";
  link.click();
  URL.revokeObjectURL(url);
}

/** Translations of every operator-facing text in the draft, one column per enabled language. */
export function TranslationsPanel({
  layout,
  onChange,
}: {
  layout: Layout;
  onChange: (translations: Translations | undefined, typing?: boolean) => void;
}) {
  const [missingOnly, setMissingOnly] = useState(false);
  const [report, setReport] = useState<string[]>([]);
  const sources = useMemo(() => screenTexts(layout, loadValueMaps()), [layout]);
  const current = layout.translations ?? empty;
  const enabled = current.languages;
  const word = (source: string, lang: ScreenLanguage) =>
    Object.hasOwn(current.texts, source) ? (current.texts[source][lang] ?? "") : "";
  const missing = (source: string) => enabled.some((lang) => !word(source, lang).trim());
  const shown = missingOnly ? sources.filter(missing) : sources;
  // Texts no longer on any screen are dropped with each edit, so the saved block stays small.
  const save = (next: Translations, typing = false) => {
    const used = new Set(sources);
    const texts = Object.fromEntries(
      Object.entries(next.texts).filter(([source]) => used.has(source)),
    );
    onChange(next.languages.length ? { languages: next.languages, texts } : undefined, typing);
  };
  function removeLanguage(lang: ScreenLanguage) {
    const used = sources.filter((source) => word(source, lang)).length;
    if (
      used &&
      !window.confirm(
        `Remove ${languageNames[lang]} and its ${used} translation${used === 1 ? "" : "s"} from this draft?`,
      )
    )
      return;
    const texts = Object.fromEntries(
      Object.entries(current.texts)
        .map(([source, row]) => {
          const rest = { ...row };
          delete rest[lang];
          return [source, rest] as const;
        })
        .filter(([, row]) => Object.keys(row).length),
    );
    save({ languages: enabled.filter((other) => other !== lang), texts });
  }
  async function importCsv(picked: File) {
    const result = parseTranslationCsv(await picked.text(), new Set(sources));
    const count = Object.keys(result.texts).length;
    if (count) save(mergeTranslations(current, result));
    setReport([
      `Imported ${count} row${count === 1 ? "" : "s"} from ${picked.name}`,
      ...result.errors,
    ]);
  }
  const addable = screenLanguages.filter((lang) => !enabled.includes(lang));
  const gaps = sources.filter(missing).length;

  return (
    <section className="sb-translations" aria-label="Translations">
      <div className="sb-row sb-translations-tools">
        <span className="sb-row" role="group" aria-label="Languages">
          {enabled.map((lang) => (
            <span key={lang} className="sb-chip" title={languageNames[lang]}>
              {lang.toUpperCase()}
              <button
                type="button"
                className="sb-bar-icon"
                aria-label={`Remove ${languageNames[lang]}`}
                onClick={() => removeLanguage(lang)}
              >
                <X size={12} />
              </button>
            </span>
          ))}
          {!!addable.length && (
            <select
              aria-label="Add language"
              value=""
              onChange={(e) => {
                if (e.target.value)
                  save({ ...current, languages: [...enabled, e.target.value as ScreenLanguage] });
              }}
            >
              <option value="">Add language…</option>
              {addable.map((lang) => (
                <option key={lang} value={lang}>
                  {languageNames[lang]} ({lang.toUpperCase()})
                </option>
              ))}
            </select>
          )}
        </span>
        <label className="sb-row">
          <input
            type="checkbox"
            checked={missingOnly}
            onChange={(e) => setMissingOnly(e.target.checked)}
          />
          Missing only
        </label>
        <small>
          {sources.length} texts{enabled.length ? ` · ${gaps} missing a translation` : ""}
        </small>
        <button
          type="button"
          className="btn"
          disabled={!sources.length}
          onClick={() => download(translationCsv(sources, layout.translations))}
        >
          <Download />
          Export CSV
        </button>
        <FileButton
          label="Import CSV"
          accept=".csv,text/csv"
          onFile={(picked) =>
            void importCsv(picked).catch((error) => setReport([(error as Error).message]))
          }
        />
      </div>
      {!!report.length && (
        <div className="sb-warning" role="status">
          <ul>
            {report.map((line, i) => (
              <li key={i}>{line}</li>
            ))}
          </ul>
          <button
            type="button"
            className="sb-bar-icon"
            aria-label="Dismiss"
            onClick={() => setReport([])}
          >
            <X size={14} />
          </button>
        </div>
      )}
      {!enabled.length ? (
        <Empty>
          Add a language to translate the screen text. Operators then see it in the language they
          pick in the top bar; untranslated text shows as written.
        </Empty>
      ) : (
        <div className="sb-translations-table">
          <table>
            <thead>
              <tr>
                <th>Source text</th>
                {enabled.map((lang) => (
                  <th key={lang}>{languageNames[lang]}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {shown.map((source) => (
                <tr key={source}>
                  <td>{source}</td>
                  {enabled.map((lang) => (
                    <td key={lang}>
                      <input
                        aria-label={`${source} in ${languageNames[lang]}`}
                        value={word(source, lang)}
                        placeholder={source}
                        maxLength={translationLimits.text}
                        onChange={(e) =>
                          save(setTranslation(current, source, lang, e.target.value), true)
                        }
                      />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
          {!shown.length && (
            <Empty>
              {sources.length ? "Every text is translated." : "The screens have no text yet."}
            </Empty>
          )}
        </div>
      )}
    </section>
  );
}
