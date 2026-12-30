import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import type { Confirm } from "../layout/behavior.ts";
import { AskModal } from "./AskModal.tsx";

type Question = { text: string; answer: (yes: boolean) => void };

/** Asks the operator before a value is written. A new question, or leaving the page, declines the open one. */
export function useConfirm(active: boolean): { confirm: Confirm; question: ReactNode } {
  const [open, setOpen] = useState<Question | null>(null);
  const pending = useRef<Question | null>(null);
  const settle = useCallback((yes: boolean, next: Question | null = null) => {
    pending.current?.answer(yes);
    pending.current = next;
    setOpen(next);
  }, []);
  useEffect(() => {
    if (!active) settle(false);
  }, [active, settle]);
  useEffect(() => () => pending.current?.answer(false), []);
  const confirm = useCallback<Confirm>(
    (text) => new Promise((answer) => settle(false, { text, answer })),
    [settle],
  );
  return {
    confirm,
    question: open && (
      <AskModal
        title="Confirm"
        yes="Write"
        no="Cancel"
        onYes={() => settle(true)}
        onNo={() => settle(false)}
      >
        <p>{open.text}</p>
      </AskModal>
    ),
  };
}
