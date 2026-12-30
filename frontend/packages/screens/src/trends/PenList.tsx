import { useState } from "react";
import { Eye, EyeOff } from "lucide-react";
import type { Tag } from "@uptimehmi/model/tags.ts";
import { penLimit } from "./trendMath.ts";

export type PenTag = {
  tag: Tag;
  /** Where the value comes from. Tags with the same group stay together under it. */
  group: string;
  /** Address of the tag at its source, shown when you point at it. */
  address: string;
  /** Last value in the window as text, with its unit. */
  reading: string;
  /** Colour number of its line, or undefined while it is not plotted. */
  slot?: number;
  hidden: boolean;
};

type Props = {
  tags: PenTag[];
  onToggle: (tag: Tag) => void;
  /** Hides or shows the line of a plotted tag; it keeps its colour. */
  onHide: (tag: Tag) => void;
};

/** Every tag that can be plotted, one per row under its source. It is the legend of the chart too. */
export function PenList({ tags, onToggle, onHide }: Props) {
  const [query, setQuery] = useState("");
  const plotted = tags.filter((t) => t.slot !== undefined).length;
  const text = query.trim().toLowerCase();
  const found = tags.filter(({ tag }) => `${tag.label} ${tag.id}`.toLowerCase().includes(text));
  const groups = [...new Set(found.map((t) => t.group))];
  return (
    <aside className="pen-side">
      <div className="pen-side-head">
        <b>Tags</b>
        <small>
          {plotted} of {penLimit} plotted
        </small>
        <input
          type="search"
          aria-label="Find a tag"
          placeholder="Find a tag"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </div>
      <div className="pen-list" role="group" aria-label="Plot tags">
        {groups.map((group) => (
          <section key={group}>
            <h4>{group}</h4>
            {found
              .filter((t) => t.group === group)
              .map(({ tag, slot, hidden, reading, address }) => (
                <div key={tag.id} className="pen-row" data-pen={slot} data-hidden={hidden}>
                  <button
                    type="button"
                    className="pen-toggle"
                    aria-pressed={slot !== undefined}
                    disabled={slot === undefined && plotted >= penLimit}
                    title={address}
                    onClick={() => onToggle(tag)}
                  >
                    <i className="pen-dot" />
                    <span>{tag.label}</span>
                    <span className="mono">{reading}</span>
                  </button>
                  {slot !== undefined && (
                    <button
                      type="button"
                      className="pen-eye"
                      aria-label={`${hidden ? "Show" : "Hide"} ${tag.label}`}
                      title={hidden ? "Show on chart" : "Hide from chart"}
                      onClick={() => onHide(tag)}
                    >
                      {hidden ? <EyeOff /> : <Eye />}
                    </button>
                  )}
                </div>
              ))}
          </section>
        ))}
        {!found.length && <p className="empty">No tag matches.</p>}
      </div>
    </aside>
  );
}
