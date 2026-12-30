import { useState } from "react";

/** The zoom that was asked for, 0 to fit the page. A new object asks again, even for the same zoom. */
export type View = { zoom: number };

export function useView() {
  const [view, setView] = useState<View>({ zoom: 0 });
  return { view, zoom: view.zoom, setZoom: (zoom: number) => setView({ zoom }) };
}
