import type { ReactNode } from "react";

/** A name and what belongs to it, lined up with the labelled fields of the panel. */
export function InspectorRow({ name, children }: { name: string; children: ReactNode }) {
  return (
    <div className="sb-prop">
      <span>{name}</span>
      {children}
    </div>
  );
}
