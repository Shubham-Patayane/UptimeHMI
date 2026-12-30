import type { ReactNode } from "react";
import { Modal } from "./Modal.tsx";

/** A small window with a message and two answers. Closing it is the same as saying no. */
export function AskModal({
  title,
  yes,
  no,
  onYes,
  onNo,
  children,
}: {
  title: string;
  yes: string;
  no: string;
  onYes: () => void;
  onNo: () => void;
  children: ReactNode;
}) {
  return (
    <Modal title={title} fit onClose={onNo}>
      <div className="sb-ask">{children}</div>
      <div className="sb-ask-answers">
        <button type="button" className="btn" autoFocus onClick={onNo}>
          {no}
        </button>
        <button type="button" className="btn primary" onClick={onYes}>
          {yes}
        </button>
      </div>
    </Modal>
  );
}
