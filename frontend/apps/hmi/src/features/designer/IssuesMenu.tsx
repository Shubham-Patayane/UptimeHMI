import { useEffect, useRef, useState } from "react";
import { TriangleAlert } from "lucide-react";
import type { Issue } from "./studio.ts";

type Props = {
  issues: Issue[];
  /** The page or component an issue is in, in words. */
  placeOf: (issue: Issue) => string;
  onOpen: (issue: Issue) => void;
};

/** Counts the problems that would stop a save, and lists them. Without problems there is nothing to show. */
export function IssuesMenu({ issues, placeOf, onOpen }: Props) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const outside = (e: Event) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", outside, true);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", outside, true);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  if (!issues.length) return null;
  return (
    <div className="sb-issues" ref={root}>
      <button
        className="sb-chip"
        aria-expanded={open}
        aria-haspopup="true"
        title="Problems that would stop this layout from saving"
        onClick={() => setOpen((o) => !o)}
      >
        <TriangleAlert size={13} />
        {issues.length} issue{issues.length === 1 ? "" : "s"}
      </button>
      {open && (
        <ul className="sb-issues-list" aria-label="Layout issues">
          {issues.map((issue, i) => (
            <li key={i}>
              <button
                disabled={issue.scope === "layout"}
                onClick={() => {
                  setOpen(false);
                  onOpen(issue);
                }}
              >
                <TriangleAlert size={13} aria-hidden="true" />
                <span>
                  <strong>{placeOf(issue)}</strong>
                  {issue.message}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
