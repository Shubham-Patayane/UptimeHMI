import { useState } from "react";
import type { Tag, Values } from "@uptimehmi/model/tags.ts";
import { formatValue } from "../../layout/format.ts";

export function TagTable({
  columns,
  values,
  catalog,
}: {
  columns: string[];
  values: Values;
  catalog: Tag[];
}) {
  const [query, setQuery] = useState("");
  const chosen = columns.length ? catalog.filter((t) => columns.includes(t.id)) : catalog;
  const needle = query.trim().toLowerCase();
  const rows = needle
    ? chosen.filter((t) => [t.label, t.id, t.unit].some((s) => s.toLowerCase().includes(needle)))
    : chosen;
  return (
    <div className="sb-table">
      <input
        type="search"
        placeholder="Filter tags"
        aria-label="Filter tags"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
      />
      <div className="sb-table-scroll">
        <table>
          <thead>
            <tr>
              <th scope="col">Tag</th>
              <th scope="col">Value</th>
              <th scope="col">Unit</th>
              <th scope="col">Range</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((t) => (
              <tr key={t.id}>
                <th scope="row">{t.label}</th>
                <td className="sb-table-value">{formatValue(t, values[t.id])}</td>
                <td>{t.unit}</td>
                <td>{t.type === "boolean" ? "On / Off" : `${t.min} – ${t.max}`}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {!rows.length && <p className="sb-extra-empty">No tags match.</p>}
      </div>
    </div>
  );
}
