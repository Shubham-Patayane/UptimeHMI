import { Plus, Trash2 } from "lucide-react";
import {
  acceptsTag,
  diagramTypes,
  limits,
  type DiagramItem,
  type Widget,
} from "@uptimehmi/model/screens.ts";
import type { Tag } from "@uptimehmi/model/tags.ts";
import { newId } from "@uptimehmi/model/newId.ts";
import type { Diagram } from "@uptimehmi/screens/widgets/Diagram.tsx";

type Type = DiagramItem["type"];

// Items accept only the tags their symbol can show; a pipe can follow any tag.
export function DiagramEditor({
  widget,
  catalog,
  onChange,
}: {
  widget: Diagram;
  catalog: Tag[];
  onChange: (next: Widget) => void;
}) {
  const { items, pipes } = widget;
  const tagOptions = (type?: Type) =>
    (type ? catalog.filter((t) => acceptsTag(type, t)) : catalog).map((t) => (
      <option key={t.id} value={t.id}>
        {t.label}
      </option>
    ));
  const label = (id: string) => {
    const index = items.findIndex((item) => item.id === id);
    return index < 0 ? "Missing item" : `${items[index].type} ${index + 1}`;
  };

  function setItem(id: string, change: Partial<DiagramItem>) {
    onChange({
      ...widget,
      items: items.map((item) => (item.id === id ? { ...item, ...change } : item)),
    });
  }

  function setPipe(id: string, change: Partial<Diagram["pipes"][number]>) {
    onChange({ ...widget, pipes: pipes.map((p) => (p.id === id ? { ...p, ...change } : p)) });
  }

  function setType(item: DiagramItem, value: string) {
    const type = diagramTypes.find((t) => t === value);
    if (!type) return;
    const keep = catalog.find((t) => t.id === item.tag);
    const tag =
      keep && acceptsTag(type, keep)
        ? keep.id
        : (catalog.find((t) => acceptsTag(type, t))?.id ?? item.tag);
    setItem(item.id, { type, tag });
  }

  return (
    <section className="sb-diagram-editor" aria-label="Diagram">
      <div className="sb-row">
        <strong>Diagram items</strong>
        <small>
          {items.length} / {limits.diagramItems}
        </small>
      </div>
      {items.map((item) => (
        <div key={item.id} className="sb-diagram-row">
          <select
            aria-label="Item type"
            value={item.type}
            onChange={(e) => setType(item, e.target.value)}
          >
            {diagramTypes.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
          <select
            aria-label="Item tag"
            value={item.tag}
            onChange={(e) => setItem(item.id, { tag: e.target.value })}
          >
            {tagOptions(item.type)}
          </select>
          <input
            aria-label="Across, 0–100"
            type="number"
            min={0}
            max={100}
            step={1}
            value={item.x}
            onChange={(e) => setItem(item.id, { x: Number(e.target.value) })}
          />
          <input
            aria-label="Down, 0–100"
            type="number"
            min={0}
            max={100}
            step={1}
            value={item.y}
            onChange={(e) => setItem(item.id, { y: Number(e.target.value) })}
          />
          <button
            className="sb-remove"
            aria-label="Remove item"
            title="Remove item"
            onClick={() =>
              onChange({
                ...widget,
                items: items.filter((i) => i.id !== item.id),
                pipes: pipes.filter((p) => p.from !== item.id && p.to !== item.id),
              })
            }
          >
            <Trash2 size={14} />
          </button>
        </div>
      ))}
      <button
        disabled={items.length >= limits.diagramItems}
        onClick={() =>
          onChange({
            ...widget,
            items: [...items, { id: newId(), type: "pump", tag: catalog[0].id, x: 50, y: 50 }],
          })
        }
      >
        <Plus size={14} />
        Add item
      </button>

      <div className="sb-row">
        <strong>Pipes</strong>
        <small>
          {pipes.length} / {limits.diagramPipes}
        </small>
      </div>
      {pipes.map((pipe) => (
        <div key={pipe.id} className="sb-diagram-row">
          {(["from", "to"] as const).map((end) => (
            <select
              key={end}
              aria-label={end === "from" ? "From" : "To"}
              value={pipe[end]}
              onChange={(e) => setPipe(pipe.id, { [end]: e.target.value })}
            >
              {items.map((item) => (
                <option key={item.id} value={item.id}>
                  {label(item.id)}
                </option>
              ))}
            </select>
          ))}
          <select
            aria-label="Pipe tag"
            value={pipe.tag}
            onChange={(e) => setPipe(pipe.id, { tag: e.target.value })}
          >
            {tagOptions()}
          </select>
          <button
            className="sb-remove"
            aria-label="Remove pipe"
            title="Remove pipe"
            onClick={() =>
              onChange({
                ...widget,
                pipes: pipes.filter((p) => p.id !== pipe.id),
              })
            }
          >
            <Trash2 size={14} />
          </button>
        </div>
      ))}
      <button
        disabled={items.length < 2 || pipes.length >= limits.diagramPipes}
        onClick={() =>
          onChange({
            ...widget,
            pipes: [
              ...pipes,
              { id: newId(), from: items[0].id, to: items[1].id, tag: catalog[0].id },
            ],
          })
        }
      >
        <Plus size={14} />
        Add pipe
      </button>
    </section>
  );
}
