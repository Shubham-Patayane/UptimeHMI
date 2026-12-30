import { cardOf, shownFields, type CardField } from "@uptimehmi/model/widgetCards.ts";
import type { Widget } from "@uptimehmi/model/screens.ts";

const choiceTitles: Record<string, string> = {
  momentary: "Momentary",
  toggle: "Toggle",
  write: "Write value",
  nav: "Go to page",
  dialog: "Pop-up dialog",
  "24h": "24-hour",
  "12h": "12-hour",
  datetime: "Date and time",
  ok: "OK",
  warn: "Warning",
  alarm: "Alarm",
  page: "Page",
  horizontal: "Horizontal",
  vertical: "Vertical",
  contain: "Contain",
  cover: "Cover",
  fill: "Fill",
  "1": "1 min",
  "5": "5 min",
  "15": "15 min",
  "60": "60 min",
};

function valuesOf(widget: Widget): Record<string, unknown> {
  const card = cardOf(widget.kind);
  if (card?.packed && "props" in widget) return widget.props as Record<string, unknown>;
  return widget as unknown as Record<string, unknown>;
}

function writeField(widget: Widget, key: string, value: string | number | boolean): Widget {
  const card = cardOf(widget.kind);
  if (card?.packed && "props" in widget) {
    return {
      ...widget,
      props: {
        ...(widget as { props: Record<string, string | number | boolean> }).props,
        [key]: value,
      },
    } as Widget;
  }
  return { ...widget, [key]: value } as Widget;
}

function Field({
  field,
  value,
  pages,
  onChange,
}: {
  field: CardField;
  value: unknown;
  pages: readonly { id: string; name: string }[];
  onChange: (next: string | number | boolean, typing?: boolean) => void;
}) {
  if (field.hold === "flag") {
    return (
      <label className="sb-check">
        <input
          type="checkbox"
          checked={value === true}
          onChange={(e) => onChange(e.target.checked)}
        />
        {field.title}
      </label>
    );
  }
  if (field.hold === "number") {
    return (
      <label>
        {field.title}
        <input
          type="number"
          step={field.whole ? 1 : "any"}
          min={field.min}
          max={field.max}
          value={typeof value === "number" ? value : 0}
          onChange={(e) => {
            let next = Number(e.target.value);
            if (e.target.value === "" || !Number.isFinite(next)) return;
            if (field.whole) next = Math.round(next);
            if (field.min != null) next = Math.max(field.min, next);
            if (field.max != null) next = Math.min(field.max, next);
            onChange(next, true);
          }}
        />
      </label>
    );
  }
  if (field.hold === "choice") {
    const current = value === undefined || value === null ? "" : String(value);
    return (
      <label>
        {field.title}
        <select
          value={current}
          onChange={(e) => {
            const match = field.choices?.find((choice) => String(choice) === e.target.value);
            if (match !== undefined) onChange(match);
          }}
        >
          {(field.choices ?? []).map((choice) => (
            <option key={String(choice)} value={String(choice)}>
              {choiceTitles[String(choice)] ?? String(choice)}
            </option>
          ))}
        </select>
      </label>
    );
  }
  if (field.hold === "page") {
    const current = typeof value === "string" ? value : "";
    return (
      <label>
        {field.title}
        <select value={current} onChange={(e) => onChange(e.target.value)}>
          <option value="">None</option>
          {!!current && !pages.some((page) => page.id === current) && (
            <option value={current} disabled>
              Missing page
            </option>
          )}
          {pages.map((page) => (
            <option key={page.id} value={page.id}>
              {page.name || "Untitled"}
            </option>
          ))}
        </select>
      </label>
    );
  }
  return (
    <label>
      {field.title}
      <input
        value={typeof value === "string" ? value : ""}
        maxLength={64}
        onChange={(e) => onChange(e.target.value, true)}
      />
    </label>
  );
}

/** Inspector fields generated from a widget card. Empty for cards that only bind a tag. */
export function CardPanel({
  widget,
  pages,
  onChange,
}: {
  widget: Widget;
  pages: readonly { id: string; name: string }[];
  onChange: (next: Widget, typing?: boolean) => void;
}) {
  const card = cardOf(widget.kind);
  if (!card?.fields.length) return null;
  const values = valuesOf(widget);
  return (
    <>
      {shownFields(card, values).map((field) => (
        <Field
          key={field.key}
          field={field}
          value={values[field.key]}
          pages={pages}
          onChange={(next, typing) => onChange(writeField(widget, field.key, next), typing)}
        />
      ))}
    </>
  );
}
