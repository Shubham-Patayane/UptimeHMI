import type { CSSProperties, ReactNode } from "react";
import type { Tone } from "./tones.ts";
import "./tones.css";
import "./rowTable.css";

type Props = {
  /** Headings, in the order of the cells of a Row. An empty one stands over the buttons. */
  columns: ReactNode[];
  /** Class of this list. Its stylesheet sets `grid-template-columns`. */
  className: string;
  /** For lists whose number of columns depends on the data. */
  style?: CSSProperties;
  children: ReactNode;
};

/** A list with one item per row. All rows share the columns, so they line up. */
export function RowTable({ columns, className, style, children }: Props) {
  return (
    <div className="row-table">
      <div className={`row-list ${className}`} style={style}>
        <div className="row-line row-head" aria-hidden="true">
          {columns.map((column, i) => (
            <span key={i}>{column}</span>
          ))}
        </div>
        {children}
      </div>
    </div>
  );
}

type RowProps = {
  /** Tints the row, for an item that needs someone. */
  tone?: Tone;
  /** What stands below the cells over the full width while the row is open, see RowToggle. */
  details?: ReactNode;
  children: ReactNode;
};

/** One item of a RowTable. Give it one child per column; `small` in a cell is its second line. */
export function Row({ tone, details, children }: RowProps) {
  return (
    <div className="row-line" data-tone={tone}>
      {children}
      {details && <div className="row-details">{details}</div>}
    </div>
  );
}
