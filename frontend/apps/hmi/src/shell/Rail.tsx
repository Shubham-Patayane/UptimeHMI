import type { ReactNode } from "react";
import type { User } from "@uptimehmi/model/protocol.ts";
import { t, type Lang } from "../i18n.ts";
import { RailFrame } from "./RailFrame.tsx";
import { restricted, views, type View } from "./views.ts";

type Props = {
  brand: ReactNode;
  user: User;
  lang: Lang;
  active: View;
  alarmCount: number;
  mini?: boolean;
  pinned?: boolean;
  onPin?: () => void;
  onSignOut: () => void;
};

/** The side menu of a project: the pages this person may open. */
export function Rail({ lang, alarmCount, user, ...frame }: Props) {
  const keys = Object.keys(views) as View[];
  const engineering = keys.indexOf("sequences");
  const items = (part: View[]) =>
    part
      .filter((key) => !restricted(key, user))
      .map((key) => ({
        key,
        title: t(lang, views[key][0]),
        icon: views[key][1],
        count: key === "alarms" ? alarmCount : 0,
      }));
  const heading = (key: "operations" | "engineering") => t(lang, key).toLocaleUpperCase(lang);
  return (
    <RailFrame
      {...frame}
      label="Station"
      user={user}
      groups={[
        { title: heading("operations"), items: items(keys.slice(0, engineering)) },
        { title: heading("engineering"), items: items(keys.slice(engineering)) },
      ].filter((group) => group.items.length)}
      onPick={(key) => {
        location.hash = key;
      }}
    />
  );
}
