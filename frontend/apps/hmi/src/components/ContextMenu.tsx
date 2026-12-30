import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";
import { createPortal } from "react-dom";
import type { LucideIcon } from "lucide-react";
import "./contextMenu.css";

export type MenuItem =
  | { label: string; icon: LucideIcon; run: () => void; disabled?: boolean; danger?: boolean }
  | "divider";

/** A menu at one point of the window: under the pointer, or below a button (see MoreMenu). */
export function ContextMenu({
  x,
  y,
  align = "start",
  anchor,
  items,
  onClose,
}: {
  x: number;
  y: number;
  /** Which edge of the menu stands at `x`. */
  align?: "start" | "end";
  /** The button that opened the menu; it closes the menu itself. */
  anchor?: HTMLElement | null;
  items: MenuItem[];
  onClose: () => void;
}) {
  const menu = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ left: x, top: y });
  const close = useRef(onClose);
  close.current = onClose;
  const opener = useRef(anchor);
  opener.current = anchor;

  useLayoutEffect(() => {
    const { width, height } = menu.current!.getBoundingClientRect();
    setPos({
      left: Math.max(4, Math.min(align === "end" ? x - width : x, window.innerWidth - width - 4)),
      top: Math.max(4, Math.min(y, window.innerHeight - height - 4)),
    });
    menu.current!.querySelector<HTMLButtonElement>("button:enabled")?.focus();
  }, [x, y, align]);

  useEffect(() => {
    const outside = (e: Event) => {
      const at = e.target as Node;
      if (!menu.current?.contains(at) && !opener.current?.contains(at)) close.current();
    };
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        close.current();
      }
    };
    const dismiss = () => close.current();
    document.addEventListener("pointerdown", outside, true);
    document.addEventListener("keydown", onKey);
    window.addEventListener("resize", dismiss);
    window.addEventListener("blur", dismiss);
    return () => {
      document.removeEventListener("pointerdown", outside, true);
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("resize", dismiss);
      window.removeEventListener("blur", dismiss);
    };
  }, []);

  function roam(e: KeyboardEvent) {
    const step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    const buttons = [...menu.current!.querySelectorAll<HTMLButtonElement>("button:enabled")];
    if (!step || !buttons.length) return;
    e.preventDefault();
    const at = buttons.indexOf(document.activeElement as HTMLButtonElement);
    buttons[(at + step + buttons.length) % buttons.length].focus();
  }

  return createPortal(
    <div
      ref={menu}
      className="context-menu"
      role="menu"
      style={pos}
      onKeyDown={roam}
      onContextMenu={(e) => e.preventDefault()}
    >
      {items.map((item, i) =>
        item === "divider" ? (
          <hr key={i} role="separator" />
        ) : (
          <button
            key={item.label}
            type="button"
            role="menuitem"
            disabled={item.disabled}
            data-danger={item.danger}
            onClick={() => {
              onClose();
              item.run();
            }}
          >
            <item.icon size={14} aria-hidden="true" />
            {item.label}
          </button>
        ),
      )}
    </div>,
    document.body,
  );
}
