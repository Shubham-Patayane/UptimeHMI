import { Empty } from "../../components/Empty.tsx";
import { ErrorText } from "../../components/ErrorText.tsx";
import { CardHead } from "../../components/CardHead.tsx";
import { readTheme } from "../../themes.ts";
import { useState } from "react";
import { limits } from "@uptimehmi/model/screens.ts";
import { parseTheme, themeId, type AppTheme, type ThemeFile } from "@uptimehmi/model/themes.ts";
import { Palette, Plus } from "lucide-react";
import { ThemeForm, type ThemeDraft } from "./ThemeForm.tsx";
import { ThemeImport } from "./ThemeImport.tsx";
import { ThemeRow } from "./ThemeRow.tsx";
import { projectThemeKey, themeMenu } from "../../themes.ts";
import "./themes.css";

/** Makes app themes in the browser. They are saved with the project, so every panel offers them. */
export function Themes({
  themes,
  editable,
  save,
  pick,
}: {
  themes: AppTheme[];
  editable: boolean;
  save: (themes: AppTheme[]) => Promise<void>;
  /** Shows a theme on this panel. */
  pick: (key: string) => void;
}) {
  const [draft, setDraft] = useState<ThemeDraft | null>(null);
  const [error, setError] = useState("");
  const full = themes.length >= limits.appThemes;
  const menu = themeMenu(themes);
  const open = (next: ThemeDraft | null) => {
    setError("");
    setDraft(next);
  };

  async function submit() {
    if (!draft) return;
    let checked: ThemeFile;
    try {
      checked = parseTheme({ name: draft.name, scheme: draft.scheme, colors: draft.colors });
    } catch (problem) {
      return setError((problem as Error).message);
    }
    const name = checked.name.toLowerCase();
    if (themes.some((theme) => theme.id !== draft.id && theme.name.toLowerCase() === name))
      return setError("Another theme has this name.");
    const id =
      draft.id ??
      themeId(
        checked.name,
        themes.map((theme) => theme.id),
      );
    const theme: AppTheme = { id, ...checked };
    const known = themes.some((item) => item.id === id);
    try {
      await save(known ? themes.map((t) => (t.id === id ? theme : t)) : [...themes, theme]);
    } catch {
      return; // The app already said why.
    }
    open(null);
    pick(projectThemeKey(id));
  }

  return (
    <section className="card">
      <CardHead
        icon={Palette}
        title="Themes"
        note="Every panel of this project finds them in the theme menu."
      >
        <ThemeImport
          disabled={!editable || full || !!draft}
          onImport={(theme) => open({ id: null, ...theme })}
          onError={setError}
        />
        <button
          className="btn primary"
          disabled={!editable || full || !!draft}
          onClick={() =>
            open({
              id: null,
              name: "",
              ...readTheme(document.documentElement.dataset.theme ?? "light"),
            })
          }
        >
          <Plus />
          New theme
        </button>
      </CardHead>
      {!themes.length && !draft && (
        <Empty>No themes yet. Make your own colours for the whole app.</Empty>
      )}
      {themes.map((theme) => (
        <ThemeRow
          key={theme.id}
          theme={theme}
          editable={editable}
          full={full}
          onUse={() => pick(projectThemeKey(theme.id))}
          onEdit={() => open(theme)}
          onDuplicate={() =>
            open({ ...theme, id: null, name: `${theme.name} copy`.slice(0, limits.name) })
          }
          onRemove={() =>
            void save(themes.filter((item) => item !== theme))
              .then(() => draft?.id === theme.id && open(null))
              .catch(() => {})
          }
        />
      ))}
      {(draft || error) && (
        <div className="file">
          {draft && (
            <ThemeForm
              draft={draft}
              menu={menu}
              editable={editable}
              onChange={setDraft}
              onSubmit={() => void submit()}
              onCancel={() => open(null)}
            />
          )}
          <ErrorText>{error}</ErrorText>
        </div>
      )}
    </section>
  );
}
