import { useState } from "react";
import { CardHead } from "../../components/CardHead.tsx";
import { Calculator, Plus } from "lucide-react";
import type { Tag, Values } from "@uptimehmi/model/tags.ts";
import { virtualLimits, type VirtualTag } from "@uptimehmi/model/virtual.ts";
import { Empty } from "../../components/Empty.tsx";
import { RowTable } from "../../components/RowTable.tsx";
import { VirtualTagEditor } from "./VirtualTagEditor.tsx";
import { VirtualTagRow } from "./VirtualTagRow.tsx";
import "./virtual.css";

type Props = {
  list: VirtualTag[];
  /** Simulator and OPC UA tags a virtual tag may read. */
  signals: Tag[];
  values: Values;
  editable: boolean;
  save: (list: VirtualTag[]) => Promise<void>;
};

const blank = (taken: Set<string>): VirtualTag => {
  let n = 1;
  while (taken.has(`calc_${n}`)) n++;
  return {
    id: `calc_${n}`,
    label: `Calculated ${n}`,
    unit: "",
    type: "number",
    min: 0,
    max: 100,
    expression: "",
  };
};

/** The virtual tags of the project, with the form to add and edit them. */
export function VirtualTags({ list, signals, values, editable, save }: Props) {
  const [editing, edit] = useState<{ tag: VirtualTag; fresh: boolean }>();
  const taken = new Set([...signals, ...list].map((t) => t.id));
  return (
    <section className="card logic">
      <CardHead
        icon={Calculator}
        title="Virtual tags"
        count={list.length}
        note="Calculated on the station every tick · read-only everywhere"
      >
        {editable && (
          <button
            className="btn primary"
            disabled={!!editing || list.length >= virtualLimits.tags}
            onClick={() => edit({ tag: blank(taken), fresh: true })}
          >
            <Plus />
            Add tag
          </button>
        )}
      </CardHead>
      {editing && (
        <VirtualTagEditor
          key={editing.tag.id}
          {...editing}
          list={list}
          signals={signals}
          values={values}
          cancel={() => edit(undefined)}
          publish={save}
        />
      )}
      {!list.length && !editing && (
        <Empty>No virtual tags. Add one to combine readings into a new signal.</Empty>
      )}
      {list.length > 0 && (
        <RowTable className="logic-tags" columns={["Tag", "Expression", "Type", "Value", ""]}>
          {list.map((tag) => (
            <VirtualTagRow
              key={tag.id}
              tag={tag}
              value={values[tag.id]}
              busy={!!editing}
              onEdit={editable ? () => edit({ tag, fresh: false }) : undefined}
              onRemove={
                editable
                  ? () => void save(list.filter((t) => t !== tag)).catch(() => {})
                  : undefined
              }
            />
          ))}
        </RowTable>
      )}
    </section>
  );
}
