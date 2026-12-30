import type { KeyboardEvent } from "react";

type CanvasKeys = {
  drawing: boolean;
  active: number;
  full: boolean;
  editableIds: string[];
  finishPipe: () => void;
  cancelDraw: () => void;
  duplicate: () => void;
  pick: (ids: string[]) => void;
  copy: () => void;
  paste?: () => void;
  remove: () => void;
  nudge: (key: string, fine: boolean) => boolean;
};

export function canvasKeyDown(event: KeyboardEvent, keys: CanvasKeys) {
  if (keys.drawing) {
    if (event.key === "Escape") {
      event.preventDefault();
      keys.cancelDraw();
    } else if (event.key === "Enter") {
      event.preventDefault();
      keys.finishPipe();
    }
    return;
  }
  if (event.target !== event.currentTarget) return;
  const key = event.key;
  const mod = event.ctrlKey || event.metaKey;
  const letter = mod ? key.toLowerCase() : "";
  if (letter === "d") {
    event.preventDefault();
    if (keys.active && !keys.full) keys.duplicate();
  } else if (letter === "a") {
    event.preventDefault();
    keys.pick(keys.editableIds);
  } else if (letter === "c") {
    if (keys.active) {
      event.preventDefault();
      keys.copy();
    }
  } else if (letter === "v") {
    event.preventDefault();
    keys.paste?.();
  } else if (key === "Escape") {
    event.preventDefault();
    keys.pick([]);
  } else if ((key === "Delete" || key === "Backspace") && keys.active) {
    event.preventDefault();
    keys.remove();
  } else if (!mod && keys.nudge(key, event.shiftKey)) {
    event.preventDefault();
  }
}
