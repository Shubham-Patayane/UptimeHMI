import type { ReactNode } from "react";
import { ChevronDown, ChevronRight, type LucideIcon } from "lucide-react";

type Props = {
  title: string;
  icon: LucideIcon;
  count: number;
  open: boolean;
  onToggle: () => void;
  action?: { label: string; icon: LucideIcon; run: () => void; disabled?: boolean; title?: string };
  children: ReactNode;
};

/** One folding group of the tree, with its count and an action. */
export function TreeSection({ title, icon: Icon, count, open, onToggle, action, children }: Props) {
  const Fold = open ? ChevronDown : ChevronRight;
  return (
    <section className="sb-tree-section" aria-label={title}>
      <div className="sb-tree-head">
        <button className="sb-tree-toggle" data-nav onClick={onToggle} aria-expanded={open}>
          <Icon size={14} />
          <span>{title}</span>
          <span className="sb-tree-badge">{count}</span>
          <Fold className="sb-tree-fold" size={13} />
        </button>
        {action && (
          <button
            className="sb-tree-icon"
            title={action.title ?? action.label}
            aria-label={action.label}
            disabled={action.disabled}
            onClick={action.run}
          >
            <action.icon size={14} />
          </button>
        )}
      </div>
      {open && <div className="sb-tree-list">{children}</div>}
    </section>
  );
}
