import { useState } from "react";
import { usePaneWidth } from "../components/panes.ts";
import { isMini, railPane, railWidth } from "./railWidth.ts";

const key = "uptimehmi-rail";

/** The side menu: pinned beside the page or hidden until it is needed, and its width. Kept on this panel. */
export function useRail() {
  const [pinned, setPinned] = useState(() => localStorage.getItem(key) !== "closed");
  const [width, setWidth] = usePaneWidth(railPane);
  const toggle = () => {
    localStorage.setItem(key, pinned ? "closed" : "open");
    setPinned(!pinned);
  };
  return {
    pinned,
    toggle,
    width,
    mini: isMini(width),
    resize: (next: number) => setWidth(railWidth(next)),
  };
}

export type RailState = ReturnType<typeof useRail>;
