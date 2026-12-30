import { Languages, Palette } from "lucide-react";
import { languages, type Lang } from "../i18n.ts";

type ThemeProps = {
  theme: string;
  names: Record<string, string>;
  onChange: (theme: string) => void;
};

export function ThemePicker({ theme, names, onChange }: ThemeProps) {
  return (
    <label className="theme-pick" title="Theme">
      <Palette />
      <select aria-label="Theme" value={theme} onChange={(e) => onChange(e.target.value)}>
        {Object.keys(names).map((key) => (
          <option key={key} value={key}>
            {names[key]}
          </option>
        ))}
      </select>
    </label>
  );
}

export function LanguagePicker({ lang, onChange }: { lang: Lang; onChange: (lang: Lang) => void }) {
  return (
    <label className="theme-pick" title={languages[lang]}>
      <Languages />
      <select aria-label="Language" value={lang} onChange={(e) => onChange(e.target.value as Lang)}>
        {(Object.keys(languages) as Lang[]).map((key) => (
          <option key={key} value={key} title={languages[key]}>
            {key.toUpperCase()}
          </option>
        ))}
      </select>
    </label>
  );
}
