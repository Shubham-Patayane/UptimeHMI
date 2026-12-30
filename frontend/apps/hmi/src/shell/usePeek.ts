import { useEffect, useRef, useState, type PointerEvent } from "react";

const delay = 300;

/** Shows something while the mouse is over it. It hides a moment after the mouse leaves, on a press elsewhere and on
 * Escape. */
export function usePeek() {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const timer = useRef(0);

  useEffect(() => {
    if (!open) return;
    const press = (e: Event) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false);
    };
    const escape = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", press, true);
    document.addEventListener("keydown", escape);
    return () => {
      window.clearTimeout(timer.current);
      document.removeEventListener("pointerdown", press, true);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);

  return {
    open,
    setOpen,
    box,
    onPointerEnter: () => window.clearTimeout(timer.current),
    // A finger always "leaves" when it lifts, so on a touch panel only a press elsewhere hides it.
    onPointerLeave: (e: PointerEvent) => {
      if (e.pointerType !== "mouse") return;
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => setOpen(false), delay);
    },
  };
}
