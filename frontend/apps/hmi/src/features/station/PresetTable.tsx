import type { CSSProperties } from "react";
import { Pencil, Trash2 } from "lucide-react";
import type { Preset } from "@uptimehmi/model/protocol.ts";
import type { Tag } from "@uptimehmi/model/tags.ts";
import { Row, RowTable } from "../../components/RowTable.tsx";
import { presetColumns } from "./presetColumns.ts";
import "./presets.css";

type Props = {
  presets: Preset[];
  /** The tags a preset can write. */
  tags: Tag[];
  /** A preset is being edited. */
  editing: boolean;
  edit?: (index: number) => void;
  remove?: (preset: Preset) => void;
  apply?: (index: number) => void;
};

/** More settings than this do not fit beside each other. */
const columnLimit = 5;

/** One preset per row and one setting per column, so presets are easy to compare. */
export function PresetTable({ presets, tags, editing, edit, remove, apply }: Props) {
  const columns = presetColumns(presets, tags);
  return (
    <RowTable
      className={columns.length > columnLimit ? "preset-rows preset-many" : "preset-rows"}
      style={{ "--settings": Math.max(1, columns.length) } as CSSProperties}
      columns={["Preset", ...columns.map((column) => column.label), ""]}
    >
      {presets.map((preset, index) => (
        <Row key={preset.name}>
          <b className="preset-name">{preset.name}</b>
          {columns.map((column) => {
            const value = column.show(preset);
            return (
              <span key={column.id} className="preset-setting" data-unset={!value || undefined}>
                <span className="preset-label">{column.label} </span>
                {value || "–"}
              </span>
            );
          })}
          <div className="row preset-buttons">
            <button className="btn" disabled={!apply} onClick={() => apply?.(index)}>
              {preset.values ? "Load" : "Apply"}
            </button>
            {edit && (
              <button
                className="btn"
                aria-label={`Edit ${preset.name}`}
                disabled={editing}
                onClick={() => edit(index)}
              >
                <Pencil />
              </button>
            )}
            {remove && (
              <button
                className="btn danger"
                aria-label={`Remove ${preset.name}`}
                disabled={editing}
                onClick={() => remove(preset)}
              >
                <Trash2 />
              </button>
            )}
          </div>
        </Row>
      ))}
    </RowTable>
  );
}
