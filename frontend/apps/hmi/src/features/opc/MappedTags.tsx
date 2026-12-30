import { useState } from "react";
import { CardHead } from "../../components/CardHead.tsx";
import { MonitorPlay, Tags } from "lucide-react";
import {
  plcLabel,
  tagEndpoint,
  tagLimit,
  type Mapping,
  type Source,
} from "@uptimehmi/model/opc.ts";
import { limits } from "@uptimehmi/model/screens.ts";
import type { Values } from "@uptimehmi/model/tags.ts";
import { Empty } from "../../components/Empty.tsx";
import { ErrorText } from "../../components/ErrorText.tsx";
import { RowTable } from "../../components/RowTable.tsx";
import { matches } from "../../components/matches.ts";
import { SearchBox } from "../../components/SearchBox.tsx";
import { MappedTag } from "./MappedTag.tsx";
import "./mappedTags.css";

type Props = {
  tags: Mapping[];
  source: Source;
  values: Values;
  faults?: Record<string, string>;
  /** The project has no room for another page. */
  full: boolean;
  error: string;
  edit: (tag: Mapping) => void;
  remove: (tag: Mapping) => void;
  generate: (tags: Mapping[]) => void;
};

/** The tags read from the PLC. The ticked ones go on a generated page. */
export function MappedTags({
  tags,
  source,
  values,
  faults,
  full,
  error,
  edit,
  remove,
  generate,
}: Props) {
  const [excluded, setExcluded] = useState<string[]>([]);
  const [query, setQuery] = useState("");
  const selected = tags.filter((tag) => !excluded.includes(tag.id));
  // With several PLCs, each tag says which one it comes from.
  const plcOf = (tag: Mapping) =>
    source.endpoints?.length ? plcLabel(source, tagEndpoint(tag, source.endpoint)) : "";
  const shown = tags.filter((tag) => matches(query, tag.label, tag.node, tag.unit, plcOf(tag)));
  const allTicked = shown.every((tag) => !excluded.includes(tag.id));

  function tick(changed: Mapping[], on: boolean) {
    const ids = changed.map((tag) => tag.id);
    const rest = excluded.filter((id) => !ids.includes(id));
    setExcluded(on ? rest : [...rest, ...ids]);
  }

  return (
    <section className="card">
      <CardHead icon={Tags} title="Mapped tags" count={`${tags.length} / ${tagLimit}`}>
        <div className="row">
          {tags.length > 0 && (
            <>
              <SearchBox label="Find a tag" value={query} onChange={setQuery} />
              <button
                className="link"
                disabled={!shown.length}
                onClick={() => tick(shown, !allTicked)}
              >
                {allTicked ? "Clear selection" : "Select all"}
              </button>
            </>
          )}
          <button
            className="btn primary"
            disabled={full || !selected.length || selected.length > limits.widgets}
            onClick={() => generate(selected)}
          >
            <MonitorPlay />
            Generate operator page ({selected.length})
          </button>
        </div>
      </CardHead>
      {full && <Empty>Page limit reached. Remove a page in Screen designer first.</Empty>}
      {selected.length > limits.widgets && (
        <Empty>Select up to {limits.widgets} tags per page.</Empty>
      )}
      <ErrorText as="p" banner>
        {error}
      </ErrorText>
      {!tags.length && (
        <Empty>
          Add mappings to create a new page with gauges and indicators. Existing pages are kept.
        </Empty>
      )}
      {tags.length > 0 && !shown.length && <Empty>No tag matches this search.</Empty>}
      {shown.length > 0 && (
        <RowTable
          className="mapped-tags"
          columns={["Tag", "NodeId", "Range", "Access", "Value", ""]}
        >
          {shown.map((tag) => (
            <MappedTag
              key={tag.id}
              tag={tag}
              plc={plcOf(tag)}
              value={values[tag.id]}
              fault={faults?.[tag.id]}
              ticked={!excluded.includes(tag.id)}
              tick={(on) => tick([tag], on)}
              edit={() => edit(tag)}
              remove={() => remove(tag)}
            />
          ))}
        </RowTable>
      )}
    </section>
  );
}
