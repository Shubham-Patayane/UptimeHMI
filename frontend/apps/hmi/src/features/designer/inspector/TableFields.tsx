import { limits, type Widget } from "@uptimehmi/model/screens.ts";
import type { Tag } from "@uptimehmi/model/tags.ts";
import type { UpdateWidget } from "./scope.ts";

type Props = {
  widget: Extract<Widget, { kind: "table" }>;
  catalog: Tag[];
  onChange: UpdateWidget;
};

/** The tags a table lists. */
export function TableFields({ widget, catalog, onChange }: Props) {
  return (
    <>
      <small>
        {widget.columns.length ? `${widget.columns.length} tags shown` : "All tags shown"}
      </small>
      {catalog.map((t) => {
        const on = widget.columns.includes(t.id);
        return (
          <label key={t.id} className="sb-check">
            <input
              type="checkbox"
              checked={on}
              disabled={!on && widget.columns.length >= limits.tableColumns}
              onChange={() =>
                onChange({
                  ...widget,
                  columns: catalog
                    .filter((c) => (c.id === t.id ? !on : widget.columns.includes(c.id)))
                    .map((c) => c.id),
                })
              }
            />
            {t.label}
            {t.unit && ` (${t.unit})`}
          </label>
        );
      })}
      {!!widget.columns.length && (
        <button onClick={() => onChange({ ...widget, columns: [] })}>Show all tags</button>
      )}
    </>
  );
}
