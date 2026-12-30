import { FormButtons } from "../../components/FormButtons.tsx";
import { readTheme } from "../../themes.ts";
import { limits } from "@uptimehmi/model/screens.ts";
import { hardToRead, type ThemeFile } from "@uptimehmi/model/themes.ts";
import { Save } from "lucide-react";
import { ThemeColorField } from "./ThemeColorField.tsx";
import { ThemeSample } from "./ThemeSample.tsx";
import { labels, groups } from "./themeLabels.ts";
import { projectThemeKey } from "../../themes.ts";

/** A theme being edited. A new one has no id until it is saved. */
export type ThemeDraft = ThemeFile & { id: string | null };

type Props = {
  draft: ThemeDraft;
  /** Every theme to copy colours from: key and name. */
  menu: Record<string, string>;
  editable: boolean;
  onChange: (draft: ThemeDraft) => void;
  onSubmit: () => void;
  onCancel: () => void;
};

export function ThemeForm({ draft, menu, editable, onChange, onSubmit, onCancel }: Props) {
  const warnings = hardToRead(draft.colors);
  return (
    <form
      className="file"
      style={{ padding: 0 }}
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit();
      }}
    >
      <h3>{draft.id ? `Edit ${menu[projectThemeKey(draft.id)] ?? "theme"}` : "New theme"}</h3>
      <div className="row">
        <label>
          Theme name
          <input
            autoFocus
            required
            maxLength={limits.name}
            value={draft.name}
            onChange={(e) => onChange({ ...draft, name: e.target.value })}
          />
        </label>
        <label>
          Copy colours from
          <select value="" onChange={(e) => onChange({ ...draft, ...readTheme(e.target.value) })}>
            <option value="" disabled>
              Choose a theme
            </option>
            {Object.entries(menu).map(([key, name]) => (
              <option key={key} value={key}>
                {name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Lists and scroll bars
          <select
            value={draft.scheme}
            onChange={(e) => onChange({ ...draft, scheme: e.target.value as ThemeFile["scheme"] })}
          >
            <option value="light">Light</option>
            <option value="dark">Dark</option>
          </select>
        </label>
      </div>
      <div className="theme-editor">
        <div className="theme-groups">
          {groups.map(([title, keys]) => (
            <fieldset key={title}>
              <legend>{title}</legend>
              {keys.map((key) => (
                <ThemeColorField
                  key={key}
                  label={labels[key]}
                  value={draft.colors[key]}
                  onChange={(value) =>
                    onChange({ ...draft, colors: { ...draft.colors, [key]: value } })
                  }
                />
              ))}
            </fieldset>
          ))}
        </div>
        <ThemeSample theme={draft} />
      </div>
      {warnings.length > 0 && (
        <div role="status">
          <b>Hard to read</b>
          <ul className="theme-warnings">
            {warnings.map(({ front, back, ratio, least }) => (
              <li key={front + back}>
                {labels[front]} on {labels[back]}: contrast {ratio.toFixed(1)}, aim for at least{" "}
                {least}
              </li>
            ))}
          </ul>
        </div>
      )}
      <FormButtons submit="Save theme" icon={Save} disabled={!editable} onCancel={onCancel} />
    </form>
  );
}
