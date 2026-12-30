import { t, type Lang } from "../i18n.ts";

/** Whether this panel is connected to its station. */
export function StationState({ online, lang }: { online: boolean; lang: Lang }) {
  return (
    <span className={`live ${online ? "" : "danger"}`}>
      {t(lang, online ? "connected" : "offline")}
    </span>
  );
}
