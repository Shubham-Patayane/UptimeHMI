import { useEffect, useId, useRef, type ReactNode, type SubmitEvent } from "react";
import { X } from "lucide-react";

/** A window over the page. The page behind waits until it closes; Escape closes it. */
export function Dialog({
  labelledBy,
  className,
  onClose,
  children,
}: {
  /** The ID of the heading inside, which names the window. */
  labelledBy: string;
  className?: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (!dialog.current?.open) dialog.current?.showModal();
  }, []);
  return (
    <dialog
      ref={dialog}
      className={className}
      aria-labelledby={labelledBy}
      onClose={onClose}
      // The page behind has shortcuts of its own, such as Escape to leave full screen.
      onKeyDown={(event) => event.stopPropagation()}
    >
      {children}
    </dialog>
  );
}

/** A window with a title, a close button and a form. */
export function FormDialog({
  title,
  onSubmit,
  onClose,
  children,
}: {
  title: string;
  onSubmit: (form: HTMLFormElement) => void;
  onClose: () => void;
  children: ReactNode;
}) {
  const id = useId();
  return (
    <Dialog labelledBy={id} onClose={onClose}>
      <form
        className="stack"
        onSubmit={(event: SubmitEvent<HTMLFormElement>) => {
          event.preventDefault();
          onSubmit(event.currentTarget);
        }}
      >
        <div className="row">
          <h3 id={id}>{title}</h3>
          <button className="btn" type="button" aria-label="Cancel" onClick={onClose}>
            <X />
          </button>
        </div>
        {children}
      </form>
    </Dialog>
  );
}
