import type { ReactNode } from "react";
import { canEngineer, type User } from "@uptimehmi/model/protocol.ts";
import { managedId } from "@uptimehmi/station-client/connection.ts";
import { t, type Lang } from "../i18n.ts";

type Props = { user: User; lang: Lang; reason: string; brand: ReactNode; actions: ReactNode };

/** Shown in place of a project that is stopped or cannot be reached. */
export function Unavailable({ user, lang, reason, brand, actions }: Props) {
  return (
    <section className="card login stack">
      {brand}
      <h3>{managedId}</h3>
      <div role="status">{reason}</div>
      {(canEngineer(user.role) || user.projects) && (
        <a href="/projects#control-room" className="link">
          {t(lang, "controlRoom")}
        </a>
      )}
      {actions}
    </section>
  );
}
