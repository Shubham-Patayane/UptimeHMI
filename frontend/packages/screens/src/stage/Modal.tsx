import { useEffect, useId, useRef, type MouseEventHandler, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import "../css/modal.css";

/** A panel over the screen with a title bar. Escape, the X and a press beside it close it. */
export function Modal({
  title,
  tools,
  fit = false,
  onClose,
  onContextMenu,
  children,
}: {
  title: string;
  /** Extra controls in the title bar, such as a search field. */
  tools?: ReactNode;
  /** As small as its content, instead of the size of a page. */
  fit?: boolean;
  onClose: () => void;
  onContextMenu?: MouseEventHandler;
  children: ReactNode;
}) {
  const titleId = useId();
  const backdrop = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // With one window over another, Escape closes the one on top.
      const top = [...document.querySelectorAll(".sb-modal-backdrop")].at(-1);
      if (e.key !== "Escape" || top !== backdrop.current) return;
      e.preventDefault();
      close.current();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  return createPortal(
    <div
      ref={backdrop}
      className="sb-modal-backdrop"
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      onContextMenu={onContextMenu}
    >
      <div
        className="sb-modal"
        data-fit={fit || undefined}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
      >
        <header className="sb-modal-head">
          <strong id={titleId}>{title}</strong>
          {tools}
          <button
            type="button"
            className="sb-modal-close"
            aria-label="Close"
            title="Close (Esc)"
            onClick={onClose}
          >
            <X size={16} />
          </button>
        </header>
        {children}
      </div>
    </div>,
    document.body,
  );
}
