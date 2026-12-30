import { useState } from "react";
import { CardHead } from "../../components/CardHead.tsx";
import { Pencil, Plus, Save } from "lucide-react";
import {
  plcLabel,
  sourceEndpoints,
  type BrowseItem,
  type Mapping,
  type Source,
} from "@uptimehmi/model/opc.ts";
import { newId } from "@uptimehmi/model/newId.ts";
import { DecimalsField } from "./DecimalsField.tsx";
import { ErrorText } from "../../components/ErrorText.tsx";
import { RoleChoices } from "../../components/RoleChoices.tsx";

export function MappingForm({
  selected,
  source,
  plc,
  submit,
  clear,
}: {
  selected?: Mapping | BrowseItem;
  /** With several PLCs, the form asks which one. */
  source?: Source;
  /** The PLC a new tag comes from. */
  plc?: string;
  submit: (tag: Mapping) => Promise<void>;
  clear: () => void;
}) {
  const editing = selected && "id" in selected ? selected : undefined;
  const [type, setType] = useState(selected?.type ?? "number");
  const [writable, setWritable] = useState(editing?.writable ?? false);
  const [writeRoles, setWriteRoles] = useState(editing?.writeRoles ?? []);
  const [error, setError] = useState("");
  return (
    <section className="card">
      <CardHead icon={editing ? Pencil : Plus} title={editing ? "Edit mapping" : "Add variable"}>
        <button className="link" onClick={clear}>
          {editing ? "Cancel" : "Clear"}
        </button>
      </CardHead>
      <form
        className="file"
        onSubmit={async (e) => {
          e.preventDefault();
          const data = new FormData(e.currentTarget);
          setError("");
          try {
            await submit({
              id: editing?.id ?? `ua_${newId()}`,
              writable,
              type,
              ...(data.has("plc") ? { endpoint: String(data.get("plc")) } : {}),
              node: String(data.get("node")),
              label: String(data.get("label")),
              unit: String(data.get("unit") ?? ""),
              min: Number(data.get("min") ?? 0),
              max: Number(data.get("max") ?? 1),
              ...(data.get("decimals") ? { decimals: Number(data.get("decimals")) } : {}),
              ...(data.get("deadband") ? { deadband: Number(data.get("deadband")) } : {}),
              ...(writable && writeRoles.length ? { writeRoles } : {}),
            });
          } catch (err) {
            setError((err as Error).message);
          }
        }}
      >
        {source?.endpoints?.length && (
          <label>
            PLC
            <select name="plc" defaultValue={editing ? (editing.endpoint ?? source.endpoint) : plc}>
              {sourceEndpoints(source).map((url) => (
                <option key={url} value={url}>
                  {plcLabel(source, url)}
                </option>
              ))}
            </select>
          </label>
        )}
        <label>
          NodeId
          <input
            className="mono"
            name="node"
            defaultValue={selected?.node}
            required
            maxLength={256}
            placeholder="ns=1;s=Pressure"
          />
        </label>
        <label>
          Label
          <input
            name="label"
            defaultValue={selected?.label.slice(0, 48)}
            required
            maxLength={48}
            placeholder="Line pressure"
          />
        </label>
        <div className="ua-pair">
          <label>
            Type
            <select
              value={type}
              onChange={(e) => setType(e.target.value === "boolean" ? "boolean" : "number")}
            >
              <option value="number">Number</option>
              <option value="boolean">Boolean</option>
            </select>
          </label>
          {type === "number" && (
            <label>
              Unit
              <input name="unit" defaultValue={editing?.unit} maxLength={16} placeholder="bar" />
            </label>
          )}
        </div>
        {type === "number" && (
          <div className="ua-pair">
            <label>
              Minimum
              <input
                name="min"
                type="number"
                step="any"
                required
                defaultValue={editing?.min ?? 0}
              />
            </label>
            <label>
              Maximum
              <input
                name="max"
                type="number"
                step="any"
                required
                defaultValue={editing?.max ?? 100}
              />
            </label>
          </div>
        )}
        {type === "number" && (
          <div className="ua-pair">
            <DecimalsField value={editing?.decimals} />
            <label title="The PLC reports a new value only once it moves by more than this. Empty reports every change.">
              Deadband
              <input
                name="deadband"
                type="number"
                step="any"
                min={0}
                defaultValue={editing?.deadband}
                placeholder="None"
              />
            </label>
          </div>
        )}
        <label className="row ua-write">
          <input
            type="checkbox"
            checked={writable}
            onChange={(e) => setWritable(e.target.checked)}
          />
          <span>
            Allow writes from HMI
            <small>
              {writable
                ? `Operators can change this PLC value.${type === "number" ? " Writes outside the minimum and maximum are rejected." : ""}`
                : "Read-only: widgets display this value but cannot change it."}
            </small>
          </span>
        </label>
        {writable && (
          <fieldset className="ua-pair">
            <legend>Roles that may write</legend>
            <RoleChoices className="row" roles={writeRoles} onChange={setWriteRoles} />
            <small>Leave every role ticked to keep the usual operator-or-higher check.</small>
          </fieldset>
        )}
        <small>
          {editing
            ? "The tag keeps its history and its place on screens when you change the NodeId."
            : "Choose a variable in the browser or enter its NodeId manually. Only scalar numbers and booleans are supported."}
        </small>
        <ErrorText>{error}</ErrorText>
        <button className="btn primary">
          <Save />
          {editing ? "Save mapping" : "Add mapping"}
        </button>
      </form>
    </section>
  );
}
