import type { Pane } from "../components/panes.ts";

/** The side menu, from only the symbols to a wide menu. It starts narrower in a small window. */
export const railPane: Pane = {
  key: "uptimehmi-rail-width",
  min: 76,
  max: 360,
  initial: globalThis.innerWidth <= 1150 ? 175 : 216,
};

const narrowest = 172;
const foldBelow = 160;

export const isMini = (width: number) => width <= railPane.min;

/** Between the symbols and the narrowest menu with names there is nothing useful, so a width in between jumps. */
export const railWidth = (width: number) =>
  width < foldBelow ? railPane.min : Math.max(narrowest, width);

/** Width that one arrow key press adds: enough to leave the symbols. */
export const railStep = (width: number) => (isMini(width) ? narrowest - railPane.min : 16);
