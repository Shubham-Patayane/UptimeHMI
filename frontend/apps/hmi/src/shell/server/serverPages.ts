import { LayoutGrid, ScrollText, Users, Waypoints } from "lucide-react";
import type { User } from "@uptimehmi/model/protocol.ts";

/** The pages of the server, by their address after the #. The first one opens by itself. */
export const serverPages = {
  map: ["systemMap", Waypoints, "What this server runs and what it is connected to."],
  "control-room": ["controlRoom", LayoutGrid, "The projects that run on this server."],
  users: ["usersRoles", Users, "Who may sign in to this server and what they may do."],
  "sign-ins": ["signInLog", ScrollText, "Who signed in and out, and from where."],
} as const;

export type ServerPage = keyof typeof serverPages;

/** Only admins manage users. The log needs an account, as the server without users keeps none. */
const mayOpen = (page: ServerPage, user: User) =>
  page === "users"
    ? user.role === "admin" || !!user.local
    : page === "sign-ins"
      ? user.role === "admin"
      : true;

export const pagesFor = (user: User) =>
  (Object.keys(serverPages) as ServerPage[]).filter((page) => mayOpen(page, user));

/** The page an address asks for, or the first one when it is unknown or not for this person. */
export function pageAt(hash: string, user: User): ServerPage {
  const page = hash.replace(/^#/, "") as ServerPage;
  return Object.hasOwn(serverPages, page) && mayOpen(page, user) ? page : "map";
}
