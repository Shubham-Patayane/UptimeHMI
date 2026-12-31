import type { ReactNode } from "react";
import type { User } from "@uptimehmi/model/protocol.ts";
import { t, type Lang } from "../../i18n.ts";
import { RailFrame } from "../RailFrame.tsx";
import { pagesFor, serverPages, type ServerPage } from "./serverPages.ts";

type Props = {
  brand: ReactNode;
  user: User;
  lang: Lang;
  active: ServerPage;
  onPick: (page: ServerPage) => void;
  /** PLCs that do not answer. */
  silent: number;
  mini: boolean;
  pinned: boolean;
  onPin: () => void;
  onSignOut: () => void;
};

/** The side menu of the server: the map, the projects and, for admins, the users. */
export function ServerRail({ lang, silent, user, ...frame }: Props) {
  const allowed = pagesFor(user);
  const group = (heading: "operations" | "administration", pages: ServerPage[]) => ({
    title: t(lang, heading).toLocaleUpperCase(lang),
    items: pages
      .filter((page) => allowed.includes(page))
      .map((page) => ({
        key: page,
        title: t(lang, serverPages[page][0]),
        icon: serverPages[page][1],
        count: page === "map" ? silent : 0,
      })),
  });
  const groups = [
    group("operations", ["map", "control-room"]),
    group("administration", ["users", "sign-ins", "usage-ping", "problem-report"]),
  ].filter(({ items }) => items.length);
  return <RailFrame {...frame} label="Server" user={user} groups={groups} />;
}
