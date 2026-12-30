import { useState } from "react";
import { CardHead } from "../../components/CardHead.tsx";
import { Eye, Pencil, Plus, Save } from "lucide-react";
import {
  manualAddress,
  modbusFormats,
  parseModbus,
  type ModbusDevice,
  type ModbusFormat,
  type ModbusTable,
  type ModbusTag,
} from "@uptimehmi/model/modbus.ts";
import { newId } from "@uptimehmi/model/newId.ts";
import { DecimalsField } from "./DecimalsField.tsx";
import { ErrorText } from "../../components/ErrorText.tsx";
import { tryModbus } from "./modbusProbe.ts";

const tableNames: Record<ModbusTable, string> = {
  holding: "Holding register (4xxxx)",
  input: "Input register (3xxxx, read only)",
  coil: "Coil (0xxxx)",
  discrete: "Discrete input (1xxxx, read only)",
};
const formatNames: Record<ModbusFormat, string> = {
  uint16: "Whole number, 16 bits",
  int16: "Whole number with sign, 16 bits",
  uint32: "Whole number, 32 bits",
  int32: "Whole number with sign, 32 bits",
  float32: "Decimal number, 32 bits",
};

type Props = {
  devices: ModbusDevice[];
  /** The device chosen for the next new tag. */
  chosen?: string;
  tag?: ModbusTag;
  submit: (tag: ModbusTag) => Promise<void>;
  clear: () => void;
};

export function ModbusTagForm({ devices, chosen, tag, submit, clear }: Props) {
  const [id] = useState(tag?.id ?? `mb_${newId()}`);
  const [device, setDevice] = useState(
    (devices.find((item) => item.id === (tag?.device ?? chosen)) ?? devices[0]).id,
  );
  const [type, setType] = useState<ModbusTag["type"]>(tag?.type ?? "number");
  const [table, setTable] = useState<ModbusTable>(tag?.table ?? "holding");
  const [address, setAddress] = useState(String(tag?.address ?? 0));
  const [writable, setWritable] = useState(tag?.writable ?? false);
  const [answer, setAnswer] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const tables: ModbusTable[] =
    type === "number" ? ["holding", "input"] : ["coil", "discrete", "holding", "input"];
  const register = table === "holding" || table === "input";
  const canWrite = type === "number" ? table === "holding" : table === "coil";

  function read(form: HTMLFormElement): ModbusTag {
    const data = new FormData(form);
    const text = (name: string) => String(data.get(name) ?? "").trim();
    const number = (name: string, fallback: number) => (text(name) ? Number(text(name)) : fallback);
    const draft = {
      id,
      type,
      device,
      table,
      label: text("label") || "This tag",
      address: Number(address),
      writable: canWrite && writable,
      ...(type === "number"
        ? {
            unit: text("unit"),
            min: number("min", 0),
            max: number("max", 100),
            format: text("format"),
            scale: number("scale", 1),
            offset: number("offset", 0),
            ...(text("decimals") ? { decimals: number("decimals", 0) } : {}),
          }
        : { unit: "", min: 0, max: 1, ...(register ? { bit: number("bit", 0) } : {}) }),
    };
    return parseModbus({ devices, tags: [draft] }).tags[0];
  }

  async function attempt(work: () => Promise<void>) {
    setError("");
    setAnswer("");
    setBusy(true);
    try {
      await work();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="card">
      <CardHead icon={tag ? Pencil : Plus} title={tag ? "Edit tag" : "Add tag"}>
        <button className="link" onClick={clear}>
          {tag ? "Cancel" : "Clear"}
        </button>
      </CardHead>
      <form
        className="file"
        onSubmit={(e) => {
          e.preventDefault();
          const form = e.currentTarget;
          void attempt(() => submit(read(form)));
        }}
      >
        <label>
          Label
          <input
            name="label"
            defaultValue={tag?.label}
            required
            maxLength={48}
            placeholder="Line pressure"
          />
        </label>
        {devices.length > 1 && (
          <label>
            Device
            <select value={device} onChange={(e) => setDevice(e.target.value)}>
              {devices.map(({ id: key, name }) => (
                <option key={key} value={key}>
                  {name}
                </option>
              ))}
            </select>
          </label>
        )}
        <div className="ua-pair">
          <label>
            Type
            <select
              value={type}
              onChange={(e) => {
                const next = e.target.value === "boolean" ? "boolean" : "number";
                setType(next);
                setTable(next === "boolean" ? "coil" : "holding");
              }}
            >
              <option value="number">Number</option>
              <option value="boolean">On/off</option>
            </select>
          </label>
          <label>
            Address
            <input
              className="mono"
              type="number"
              min={0}
              max={65535}
              required
              value={address}
              onChange={(e) => setAddress(e.target.value)}
            />
          </label>
        </div>
        <label>
          Where the device keeps it
          <select value={table} onChange={(e) => setTable(e.target.value as ModbusTable)}>
            {tables.map((key) => (
              <option key={key} value={key}>
                {type === "boolean" && (key === "holding" || key === "input")
                  ? `One bit of ${key === "holding" ? "a holding" : "an input"} register (read only)`
                  : tableNames[key]}
              </option>
            ))}
          </select>
        </label>
        <small>
          Addresses count from 0. Address {Number(address) || 0} is{" "}
          <b className="mono">{manualAddress(table, Number(address) || 0)}</b> in manuals that count
          from 1.
        </small>
        {type === "boolean" && register && (
          <label>
            Bit (0 is the lowest)
            <input name="bit" type="number" min={0} max={15} defaultValue={tag?.bit ?? 0} />
          </label>
        )}
        {type === "number" && (
          <>
            <label>
              Number format
              <select name="format" defaultValue={tag?.format ?? "uint16"}>
                {modbusFormats.map((key) => (
                  <option key={key} value={key}>
                    {formatNames[key]}
                  </option>
                ))}
              </select>
            </label>
            <div className="ua-pair">
              <label title="A device that sends 253 for 25.3 needs 0.1">
                Multiply by
                <input
                  name="scale"
                  type="number"
                  step="any"
                  required
                  defaultValue={tag?.scale ?? 1}
                />
              </label>
              <label>
                Then add
                <input
                  name="offset"
                  type="number"
                  step="any"
                  required
                  defaultValue={tag?.offset ?? 0}
                />
              </label>
              <label>
                Minimum
                <input name="min" type="number" step="any" required defaultValue={tag?.min ?? 0} />
              </label>
              <label>
                Maximum
                <input
                  name="max"
                  type="number"
                  step="any"
                  required
                  defaultValue={tag?.max ?? 100}
                />
              </label>
              <label>
                Unit
                <input name="unit" defaultValue={tag?.unit} maxLength={16} placeholder="bar" />
              </label>
              <DecimalsField value={tag?.decimals} />
            </div>
          </>
        )}
        {canWrite && (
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
                  ? `Operators can change this value in the device.${type === "number" ? " Writes outside the minimum and maximum are rejected." : ""}`
                  : "Read-only: widgets display this value but cannot change it."}
              </small>
            </span>
          </label>
        )}
        <ErrorText>{error}</ErrorText>
        <div className="row">
          <button className="btn primary" disabled={busy}>
            <Save />
            {tag ? "Save tag" : "Add tag"}
          </button>
          <button
            type="button"
            className="btn"
            disabled={busy}
            onClick={(e) => {
              const form = e.currentTarget.form!;
              void attempt(async () => {
                const wanted = read(form);
                const found = await tryModbus({
                  devices: devices.filter((item) => item.id === device),
                  tags: [wanted],
                });
                if (found.faults[id]) throw new Error(found.faults[id]);
                setAnswer(`The device holds ${String(found.values[id])} ${wanted.unit}`.trim());
              });
            }}
          >
            <Eye />
            Read once
          </button>
          {answer && <span role="status">{answer}</span>}
        </div>
      </form>
    </section>
  );
}
