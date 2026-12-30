import type { LucideIcon } from "lucide-react";
import { CardHead } from "../../components/CardHead.tsx";
import type { ReactNode } from "react";
import { Empty } from "../../components/Empty.tsx";
import { TagTable, type TagRow } from "./TagTable.tsx";

type Props = {
  icon: LucideIcon;
  title: string;
  /** Shown at the right of the heading: the state of the source or a short note. */
  note: ReactNode;
  /** The page where these tags are set up, for people who may change them. */
  manage?: { href: string; label: string };
  rows: TagRow[];
  /** Shown instead of the table when there are no tags. */
  empty?: string;
};

/** The tags of one source: a heading with its state, and the table. */
export function TagCard({ icon: Icon, title, note, manage, rows, empty }: Props) {
  return (
    <section className="card">
      <CardHead icon={Icon} title={title}>
        {note}
        {manage && (
          <a className="link" href={manage.href}>
            {manage.label}
          </a>
        )}
      </CardHead>
      {rows.length > 0 ? <TagTable label={title} rows={rows} /> : <Empty>{empty}</Empty>}
    </section>
  );
}
