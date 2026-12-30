import { useState } from "react";
import { CardHead } from "../../components/CardHead.tsx";
import { Pencil, Plug, Plus, Save, Trash2 } from "lucide-react";
import {
  modbusDeviceLimit,
  modbusPort,
  parseModbus,
  type ModbusDevice,
  type ModbusSource,
} from "@uptimehmi/model/modbus.ts";
import { newId } from "@uptimehmi/model/newId.ts";
import type { UaStatus } from "@uptimehmi/model/opc.ts";
import type { ModbusStatus } from "@uptimehmi/model/protocol.ts";
import { api } from "@uptimehmi/station-client/connection.ts";
import { tryModbus } from "./modbusProbe.ts";
import { UaState } from "./UaReadings.tsx";

type Props = {
  source: ModbusSource;
  status?: ModbusStatus;
  at: number;
  online: boolean;
  attempt: (work: () => Promise<void>) => Promise<void>;
  publish: (source: ModbusSource) => Promise<void>;
};

const states: Record<UaStatus["state"], string> = {
  off: "Disconnected",
  connecting: "Connecting",
  online: "Online",
  retrying: "No connection",
};

const freeName = (devices: ModbusDevice[], wanted: string) => {
  const taken = new Set(devices.map(({ name }) => name.toLowerCase()));
  let name = wanted;
  for (let n = 2; taken.has(name.toLowerCase()); n++) name = `${wanted} ${n}`;
  return name;
};

/** The simulated tank as one more device of the project, with IDs of its own. */
export function withTank(source: ModbusSource, demo: ModbusSource): ModbusSource {
  const [tank] = demo.devices;
  const device = { ...tank, id: newId(), name: freeName(source.devices, tank.name) };
  const tags = demo.tags.map((tag) => ({ ...tag, id: `mb_${newId()}`, device: device.id }));
  return { devices: [...source.devices, device], tags: [...source.tags, ...tags] };
}

/** Where the devices are. Reading starts by itself once a device has tags. */
export function ModbusDevices({ source, status, at, online, attempt, publish }: Props) {
  const { devices, tags } = source;
  const [editing, setEditing] = useState<ModbusDevice | "new">();
  const open = devices.length ? editing : "new";
  const writes = tags.filter((tag) => tag.writable).length;
  const save = async (device: ModbusDevice) => {
    const known = devices.some((item) => item.id === device.id);
    await publish({
      ...source,
      devices: known
        ? devices.map((item) => (item.id === device.id ? device : item))
        : [...devices, device],
    });
    setEditing(undefined);
  };
  const useTank = () =>
    void attempt(async () => {
      await publish(withTank(source, await api<ModbusSource>("modbus/demo")));
      setEditing(undefined);
    });

  return (
    <section className="card">
      <CardHead
        icon={Plug}
        title="Modbus devices"
        badge={writes ? `HMI WRITES · ${writes}` : "READ ONLY"}
      >
        {tags.length > 0 && <UaState status={status} at={at} online={online} />}
      </CardHead>
      {devices.map((device) => {
        const own = tags.filter((tag) => tag.device === device.id);
        const state = own.length && online ? status?.devices?.[device.id] : undefined;
        return (
          <div className="setting modbus-tag" key={device.id}>
            <span>
              {device.name}
              <small>
                {device.host}, port {device.port}, unit {device.unit}, {own.length} tag
                {own.length === 1 ? "" : "s"}
              </small>
              {state?.state === "retrying" && <small className="danger">{state.message}</small>}
            </span>
            {state ? (
              <span className={`live ua-${state.state}`}>{states[state.state]}</span>
            ) : (
              <small>{own.length ? "Status unavailable" : "No tags yet"}</small>
            )}
            <div className="row">
              <button
                className="btn"
                aria-label={`Edit device ${device.name}`}
                onClick={() => setEditing(device)}
              >
                <Pencil />
              </button>
              <button
                className="btn danger"
                aria-label={`Remove device ${device.name}`}
                onClick={() =>
                  void attempt(async () => {
                    const also = own.length ? ` and its ${own.length} tags` : "";
                    if (!confirm(`Remove “${device.name}”${also} from the station?`)) return;
                    await publish({
                      devices: devices.filter((item) => item !== device),
                      tags: tags.filter((tag) => tag.device !== device.id),
                    });
                    setEditing(undefined);
                  })
                }
              >
                <Trash2 />
              </button>
            </div>
          </div>
        );
      })}
      {open ? (
        <DeviceForm
          key={open === "new" ? `new-${devices.length}` : open.id}
          device={open === "new" ? undefined : open}
          suggested={freeName(devices, "Modbus device")}
          attempt={attempt}
          save={save}
          cancel={devices.length ? () => setEditing(undefined) : undefined}
          useTank={open === "new" ? useTank : undefined}
        />
      ) : (
        <div className="file">
          <div className="row">
            <button
              className="btn"
              disabled={devices.length >= modbusDeviceLimit}
              onClick={() => setEditing("new")}
            >
              <Plus />
              Add device
            </button>
          </div>
        </div>
      )}
    </section>
  );
}

type FormProps = {
  device?: ModbusDevice;
  suggested: string;
  attempt: Props["attempt"];
  save: (device: ModbusDevice) => Promise<void>;
  cancel?: () => void;
  useTank?: () => void;
};

function DeviceForm({ device, suggested, attempt, save, cancel, useTank }: FormProps) {
  const [id] = useState(device?.id ?? newId());
  const [name, setName] = useState(device?.name ?? suggested);
  const [host, setHost] = useState(device?.host ?? "");
  const [port, setPort] = useState(String(device?.port ?? modbusPort));
  const [unit, setUnit] = useState(String(device?.unit ?? 1));
  const [wordOrder, setWordOrder] = useState(device?.wordOrder ?? "high");
  const [answer, setAnswer] = useState("");
  const draft = () =>
    parseModbus({
      devices: [{ id, name, host: host.trim(), port: Number(port), unit: Number(unit), wordOrder }],
      tags: [],
    });
  return (
    <form
      className="file"
      aria-label={device ? `Edit ${device.name}` : "Add Modbus device"}
      onSubmit={(e) => {
        e.preventDefault();
        void attempt(() => save(draft().devices[0]));
      }}
    >
      <div className="modbus-device">
        <label>
          Device name
          <input value={name} required maxLength={48} onChange={(e) => setName(e.target.value)} />
        </label>
        <label>
          Device address
          <input
            value={host}
            required
            placeholder="192.168.0.10"
            onChange={(e) => setHost(e.target.value)}
          />
        </label>
        <label>
          Port
          <input
            type="number"
            min={1}
            max={65535}
            required
            value={port}
            onChange={(e) => setPort(e.target.value)}
          />
        </label>
        <label>
          Unit ID
          <input
            type="number"
            min={0}
            max={255}
            required
            value={unit}
            onChange={(e) => setUnit(e.target.value)}
          />
        </label>
        <label>
          32-bit numbers
          <select
            value={wordOrder}
            onChange={(e) => setWordOrder(e.target.value as ModbusDevice["wordOrder"])}
          >
            <option value="high">High word first</option>
            <option value="low">Low word first</option>
          </select>
        </label>
      </div>
      <div className="row">
        <button className="btn primary">
          <Save />
          Save device
        </button>
        <button
          type="button"
          className="btn"
          disabled={!host.trim()}
          onClick={() => {
            setAnswer("");
            void attempt(async () => {
              await tryModbus(draft());
              setAnswer("The device answers.");
            });
          }}
        >
          <Plug />
          Test connection
        </button>
        {cancel && (
          <button type="button" className="btn" onClick={cancel}>
            Cancel
          </button>
        )}
        {answer && <span role="status">{answer}</span>}
      </div>
      <details open={!device && !cancel}>
        <summary>What do I enter here?</summary>
        <p>
          The address, port and unit ID are in the device's manual or its network settings. Most
          devices use port 502 and unit 1. Devices behind one gateway share its address and each
          have their own unit ID. If 32-bit numbers look like nonsense, switch the word order.
        </p>
        <p>
          Modbus has no password and no encryption. Use it only on a network you trust. The server
          PC connects to the device, not this panel.
        </p>
        {useTank && (
          <p>
            No device at hand? In the UptimeHMI start window on the server PC, start{" "}
            <b>Modbus tank</b>. Then{" "}
            <button type="button" className="link modbus-try" onClick={useTank}>
              use the simulated tank
            </button>
            , which adds it as a device with its tags. If the tank runs on another PC, edit the
            device afterwards and enter that PC's address.
          </p>
        )}
      </details>
    </form>
  );
}
