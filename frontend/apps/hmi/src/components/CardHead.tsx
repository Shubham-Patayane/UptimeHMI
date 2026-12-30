import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";

/** The heading of a card: its icon and title on the left, a short note and buttons on the right. */
export function CardHead({
  icon: Icon,
  title,
  count,
  badge,
  note,
  children,
}: {
  icon: LucideIcon;
  title: ReactNode;
  /** How many items the card lists. */
  count?: ReactNode;
  /** A mark right after the title. */
  badge?: string;
  note?: ReactNode;
  /** Buttons, fields or a state, after the note. */
  children?: ReactNode;
}) {
  return (
    <div className="card-head">
      <h3>
        <Icon aria-hidden="true" />
        <span>
          {title}
          {count !== undefined && <> · {count}</>}
        </span>
        {badge && <span className="badge">{badge}</span>}
      </h3>
      {note && <small>{note}</small>}
      {children}
    </div>
  );
}
