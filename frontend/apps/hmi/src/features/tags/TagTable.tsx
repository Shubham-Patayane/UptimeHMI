import type { ReactNode } from "react";
import type { Tag } from "@uptimehmi/model/tags.ts";
import { PlcMark } from "@uptimehmi/screens/TagOptions.tsx";
import "./tagTable.css";

export type TagRow = {
  tag: Tag;
  /** Where the value comes from: a NodeId, a Modbus address or the tag's own ID. */
  address: string;
  reading: ReactNode;
  /** The switch or number field that writes the tag. Read-only tags have none, nor has a tag without a value. */
  control?: ReactNode;
};

/** One line per tag. Every table shares the same column widths, so stacked tables line up. */
export function TagTable({ label, rows }: { label: string; rows: TagRow[] }) {
  return (
    <div className="tag-table">
      <table aria-label={label}>
        <thead>
          <tr>
            <th scope="col">Tag</th>
            <th scope="col">Value</th>
            <th scope="col">Address</th>
            <th scope="col">Type</th>
            <th scope="col">Control</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(({ tag, address, reading, control }) => (
            <tr className="tag-row" key={tag.id}>
              <td className="tag-name">
                {tag.label} <PlcMark tag={tag} />
              </td>
              <td className="tag-value">{reading}</td>
              <td className="tag-address">{address}</td>
              <td className="tag-type">{tag.type}</td>
              <td className="tag-control">
                {control || (tag.writable ? "Writable" : "Read only")}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
