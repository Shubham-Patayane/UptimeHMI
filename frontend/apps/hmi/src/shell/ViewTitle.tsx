import { Maximize2, RadioTower } from "lucide-react";
import { t } from "../i18n.ts";
import type { ViewScope } from "./viewScope.ts";
import { runtimeHash, views } from "./views.ts";

/** The name of the page, who is signed in, and what the operator screens add to it. */
export function ViewTitle({ scope }: { scope: ViewScope }) {
  const { user, lang, active, canEdit } = scope;
  return (
    <div className="title">
      <h1>{t(lang, views[active][0])}</h1>
      <small className="row">
        <RadioTower />
        {user.name}
        {!user.local && ` · ${user.role}`}
      </small>
      {(active === "screens" || active === "overview") && (
        <button
          className="btn"
          title="Full-screen operator view"
          onClick={() => {
            location.hash = runtimeHash;
          }}
        >
          <Maximize2 />
          {t(lang, "fullscreen")}
        </button>
      )}
      {active === "screens" && canEdit && (
        <button
          className="btn"
          onClick={() => {
            location.hash = "designer";
          }}
        >
          Edit screens
        </button>
      )}
    </div>
  );
}
