import { useEffect, type RefObject } from "react";

/** Scrolls the row of page tabs to the page that is open. */
export function usePageTabInView(
  root: RefObject<HTMLElement | null>,
  page: string,
  visible: boolean,
) {
  useEffect(() => {
    if (visible)
      root.current
        ?.querySelector(".sb-pages [aria-pressed=true]")
        ?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [root, page, visible]);
}
