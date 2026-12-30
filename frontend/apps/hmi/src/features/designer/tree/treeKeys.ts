import type { KeyboardEvent } from "react";

/** Arrow keys walk the visible rows; Left and Right fold a section from its header. */
export function roam(e: KeyboardEvent<HTMLDivElement>) {
  const items = [
    ...e.currentTarget.querySelectorAll<HTMLButtonElement>("button[data-nav]:enabled"),
  ];
  const at = items.indexOf(document.activeElement as HTMLButtonElement);
  if (at < 0) return;
  const step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
  if (step) items[Math.max(0, Math.min(items.length - 1, at + step))].focus();
  else if (e.key === "Home") items[0].focus();
  else if (e.key === "End") items.at(-1)!.focus();
  else if (
    (e.key === "ArrowLeft" || e.key === "ArrowRight") &&
    items[at].hasAttribute("aria-expanded")
  ) {
    if ((items[at].getAttribute("aria-expanded") === "true") === (e.key === "ArrowLeft"))
      items[at].click();
  } else return;
  e.preventDefault();
}
