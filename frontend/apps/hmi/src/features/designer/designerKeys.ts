import type { KeyboardEvent } from "react";

type DesignerKeys = {
  save: () => void;
  restore: (direction: "undo" | "redo") => void;
  /** Zooms in (1) or out (-1), or fits the screen (0). Left out in the preview. */
  zoom?: (step: 1 | -1 | 0) => void;
};

/** Ctrl+S, undo and redo, and zoom, anywhere in the designer. */
export function designerKeyDown(event: KeyboardEvent, keys: DesignerKeys) {
  if (!(event.ctrlKey || event.metaKey)) return;
  const key = event.key.toLowerCase();
  if (key === "s") {
    event.preventDefault();
    keys.save();
  } else if (!(event.target instanceof HTMLInputElement) && (key === "z" || key === "y")) {
    event.preventDefault();
    keys.restore(key === "y" || event.shiftKey ? "redo" : "undo");
  } else if (keys.zoom && (key === "=" || key === "+" || key === "-")) {
    event.preventDefault();
    keys.zoom(key === "-" ? -1 : 1);
  } else if (keys.zoom && key === "0") {
    event.preventDefault();
    keys.zoom(0);
  }
}
