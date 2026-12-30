import { useState } from "react";

/** A pane whose width can be dragged: its range, its default and the localStorage key that remembers the width. */
export type Pane = { key: string; min: number; max: number; initial: number };

export function clampPane(pane: Pane, width: number): number {
  return Number.isFinite(width)
    ? Math.round(Math.max(pane.min, Math.min(pane.max, width)))
    : pane.initial;
}

/** A missing or garbled stored width falls back to the default. */
export function storedPane(pane: Pane, raw: string | null): number {
  return raw === null || raw.trim() === "" ? pane.initial : clampPane(pane, Number(raw));
}

export function usePaneWidth(pane: Pane): [number, (width: number) => void] {
  const [width, setWidth] = useState(() => storedPane(pane, localStorage.getItem(pane.key)));
  return [
    width,
    (next) => {
      const value = clampPane(pane, next);
      setWidth(value);
      localStorage.setItem(pane.key, String(value));
    },
  ];
}
