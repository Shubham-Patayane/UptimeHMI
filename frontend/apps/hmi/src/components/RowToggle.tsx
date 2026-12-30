import type { ReactNode } from "react";
import { ChevronRight } from "lucide-react";
import "./rowToggle.css";

type Props = { open: boolean; onToggle: () => void; children: ReactNode };

/** The name of a Row as a button that shows and hides the details of the row. */
export function RowToggle({ open, onToggle, children }: Props) {
  return (
    <button type="button" className="row-toggle" aria-expanded={open} onClick={onToggle}>
      {children}
      <ChevronRight aria-hidden="true" />
    </button>
  );
}
