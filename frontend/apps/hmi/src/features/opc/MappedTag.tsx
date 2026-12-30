import { Pencil, Trash2 } from "lucide-react";
import type { Mapping } from "@uptimehmi/model/opc.ts";
import type { Value } from "@uptimehmi/model/tags.ts";
import { Row } from "../../components/RowTable.tsx";
import { UaReading } from "./UaReadings.tsx";

type Props = {
  tag: Mapping;
  /** The PLC it comes from, or nothing when there is only one. */
  plc: string;
  value?: Value;
  fault?: string;
  ticked: boolean;
  tick: (on: boolean) => void;
  edit: () => void;
  remove: () => void;
};

/** One mapped tag: where it is in the PLC, its limits and its value now. */
export function MappedTag({ tag, plc, value, fault, ticked, tick, edit, remove }: Props) {
  return (
    <Row>
      <label className="mapped-name">
        <input type="checkbox" checked={ticked} onChange={(e) => tick(e.target.checked)} />
        <span>{tag.label}</span>
      </label>
      <span className="mono mapped-node">
        {tag.node}
        {plc && <small className="mono">{plc}</small>}
      </span>
      <span className="mapped-range">
        {tag.type === "number" ? `${tag.min}–${tag.max} ${tag.unit}` : "On / Off"}
      </span>
      <span className="mapped-access">
        {tag.writable ? <span className="badge">HMI WRITES</span> : "Read only"}
      </span>
      <span className="mapped-value">
        <UaReading tag={tag} value={value} fault={fault} />
      </span>
      <div className="row mapped-buttons">
        <button className="btn" aria-label={`Edit ${tag.label}`} onClick={edit}>
          <Pencil />
        </button>
        <button className="btn danger" aria-label={`Remove ${tag.label}`} onClick={remove}>
          <Trash2 />
        </button>
      </div>
    </Row>
  );
}
