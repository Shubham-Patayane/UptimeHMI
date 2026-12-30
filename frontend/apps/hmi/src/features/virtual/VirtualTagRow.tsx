import { Pencil, Trash2 } from "lucide-react";
import type { Value } from "@uptimehmi/model/tags.ts";
import type { VirtualTag } from "@uptimehmi/model/virtual.ts";
import { Row } from "../../components/RowTable.tsx";
import { format } from "./scriptModel.ts";

type Props = {
  tag: VirtualTag;
  /** Undefined while the result is unavailable. */
  value: Value | undefined;
  /** Another tag is being edited. */
  busy: boolean;
  /** Left out for people who may not change virtual tags. */
  onEdit?: () => void;
  onRemove?: () => void;
};

/** One virtual tag: its expression, its live value, and buttons to edit and remove it. */
export function VirtualTagRow({ tag, value, busy, onEdit, onRemove }: Props) {
  const remove = () => {
    if (
      confirm(
        `Remove “${tag.label}”? Screens, alarms and scripts that use it must be changed first.`,
      )
    )
      onRemove?.();
  };
  return (
    <Row>
      <div>
        <b>{tag.label}</b>
        <small className="mono">{tag.id}</small>
      </div>
      <code className="logic-expr">{tag.expression}</code>
      <div className="logic-type">
        {tag.type === "boolean" ? "On/off" : "Number"}
        {tag.decimals !== undefined && (
          <small>
            {tag.decimals} decimal{tag.decimals === 1 ? "" : "s"}
          </small>
        )}
      </div>
      <strong className={`mono logic-value ${value === undefined ? "danger" : ""}`}>
        {format(value, tag.unit)}
      </strong>
      <div className="row logic-buttons">
        {onEdit && (
          <button className="btn" aria-label={`Edit ${tag.label}`} disabled={busy} onClick={onEdit}>
            <Pencil />
          </button>
        )}
        {onRemove && (
          <button
            className="btn danger"
            aria-label={`Remove ${tag.label}`}
            disabled={busy}
            onClick={remove}
          >
            <Trash2 />
          </button>
        )}
      </div>
    </Row>
  );
}
