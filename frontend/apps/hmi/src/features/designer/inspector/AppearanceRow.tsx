import type { ReactNode } from "react";

/** One line of the appearance section: a name and its control. */
export function AppearanceRow({ name, children }: { name: string; children: ReactNode }) {
  return (
    <div className="sb-appear-row">
      <span>{name}</span>
      {children}
    </div>
  );
}

/** Buttons side by side, one of them pressed. */
export function Segments({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="sb-appear-seg" role="group" aria-label={label}>
      {children}
    </div>
  );
}
