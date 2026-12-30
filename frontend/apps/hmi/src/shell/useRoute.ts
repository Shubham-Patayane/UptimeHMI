import { useEffect, useState } from "react";
import { typing } from "../typing.ts";
import { currentView, inDesignerWindow, readRoute } from "./views.ts";

const read = () => ({ route: readRoute(), view: currentView(), ownWindow: inDesignerWindow() });

/** What the address asks for: the projects list, a view, or the full-screen operator view. */
export function useRoute() {
  const [{ route, view, ownWindow }, setPlace] = useState(read);
  const dashboard = route.area === "projects";
  const fullscreen = route.runtime;
  useEffect(() => {
    const change = () => setPlace(read());
    window.addEventListener("hashchange", change);
    window.addEventListener("popstate", change);
    return () => {
      window.removeEventListener("hashchange", change);
      window.removeEventListener("popstate", change);
    };
  }, []);
  useEffect(() => {
    if (!fullscreen) return;
    function exit(e: KeyboardEvent) {
      if (e.key === "Escape" && !typing(e.target)) location.hash = "screens";
    }
    window.addEventListener("keydown", exit);
    return () => window.removeEventListener("keydown", exit);
  }, [fullscreen]);
  return { route, dashboard, view, fullscreen, ownWindow };
}
