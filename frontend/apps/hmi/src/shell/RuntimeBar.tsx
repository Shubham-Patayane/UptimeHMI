import type { ReactNode } from "react";
import { House, Minimize2 } from "lucide-react";
import type { Project } from "@uptimehmi/model/protocol.ts";
import { screenTranslator } from "@uptimehmi/model/translations.ts";
import logo from "../brand/uptimehmi-icon-small.svg";
import { t, type Lang } from "../i18n.ts";
import { About } from "./About.tsx";
import { StationState } from "./StationState.tsx";

type Props = {
  project: Project;
  lang: Lang;
  online: boolean;
  pageId: string;
  onPage: (id: string) => void;
  pickers: ReactNode;
};

/** The bar above the full-screen operator view: the screen pages and the way back. */
export function RuntimeBar({ project, lang, online, pageId, onPage, pickers }: Props) {
  const { pages, translations } = project.layout;
  const shown = pages.find((p) => p.id === pageId) ?? pages[0];
  const screenText = screenTranslator(translations, lang);
  return (
    <header className="runtime-bar">
      <div className="row runtime-station">
        <About className="about-logo" label={t(lang, "about")}>
          <img src={logo} alt="" />
        </About>
        <b>{project.name}</b>
      </div>
      <nav className="runtime-pages" aria-label="Screen pages">
        {pages.map((p) => (
          <button type="button" key={p.id} aria-pressed={p === shown} onClick={() => onPage(p.id)}>
            {p === pages[0] && <House aria-label="Startup page" />}
            {screenText(p.name)}
          </button>
        ))}
      </nav>
      <StationState online={online} lang={lang} />
      {pickers}
      <button
        className="btn"
        onClick={() => {
          location.hash = "screens";
        }}
        title={`${t(lang, "exitFullscreen")} (Esc)`}
      >
        <Minimize2 />
        {t(lang, "exitFullscreen")}
      </button>
    </header>
  );
}
