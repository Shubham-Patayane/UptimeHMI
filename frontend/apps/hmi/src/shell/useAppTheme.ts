import { useEffect, useLayoutEffect, useMemo, useState } from "react";
import type { Project } from "@uptimehmi/model/protocol.ts";
import { managedId } from "@uptimehmi/station-client/connection.ts";
import { installProjectThemes, rememberedThemes, rememberThemes, themeMenu } from "../themes.ts";

/** The theme of this panel, from the built-in ones and those of the open project. */
export function useAppTheme(project: Project | undefined) {
  const [pickedTheme, setTheme] = useState(() => localStorage.getItem("theme") ?? "light");
  const ownThemes = useMemo(
    () => (project ? (project.themes ?? []) : rememberedThemes(managedId)),
    [project],
  );
  const themeNames = themeMenu(ownThemes);
  // Another project may not have the picked theme. The choice is kept for the project that does.
  const theme = Object.hasOwn(themeNames, pickedTheme) ? pickedTheme : "light";
  useLayoutEffect(() => {
    installProjectThemes(ownThemes);
    if (project) rememberThemes(managedId, ownThemes);
  }, [project, ownThemes]);
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem("theme", pickedTheme);
  }, [theme, pickedTheme]);
  return { theme, themeNames, setTheme };
}
