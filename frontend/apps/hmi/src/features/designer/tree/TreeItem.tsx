import type { ComponentType, MouseEvent, ReactNode } from "react";

type Props = {
  icon: ComponentType<{ size?: number; "aria-label"?: string }>;
  /** Read out by screen readers when the icon carries meaning. */
  iconLabel?: string;
  label: string;
  count?: number;
  selected: boolean;
  title?: string;
  className?: string;
  onClick: (e: MouseEvent) => void;
  /** Marks after the label. */
  children?: ReactNode;
};

/** One row of the tree that opens or selects something. */
export function TreeItem({
  icon: Icon,
  iconLabel,
  label,
  count,
  selected,
  title,
  className = "",
  onClick,
  children,
}: Props) {
  return (
    <button
      className={`sb-tree-item ${className}`.trim()}
      data-nav
      data-selected={selected}
      onClick={onClick}
      title={title}
    >
      {iconLabel ? <Icon size={13} aria-label={iconLabel} /> : <Icon size={13} />}
      <span className="sb-tree-label">{label}</span>
      {count !== undefined && <span className="sb-tree-badge">{count}</span>}
      {children}
    </button>
  );
}
