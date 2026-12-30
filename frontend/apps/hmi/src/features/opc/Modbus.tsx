import { useState } from "react";
import { CardHead } from "../../components/CardHead.tsx";
import { MonitorPlay, Pencil, Tags, Trash2 } from "lucide-react";
import {
  emptyModbus,
  manualAddress,
  modbusTagLimit,
  parseModbus,
  type ModbusSource,
  type ModbusTag,
} from "@uptimehmi/model/modbus.ts";
import type { Mapping } from "@uptimehmi/model/opc.ts";
import type { Program } from "@uptimehmi/model/program.ts";
import type { ModbusStatus, Project } from "@uptimehmi/model/protocol.ts";
import { limits, type Layout } from "@uptimehmi/model/screens.ts";
import type { Qualities, Values } from "@uptimehmi/model/tags.ts";
import { Empty } from "../../components/Empty.tsx";
import { ErrorText } from "../../components/ErrorText.tsx";
import { ModbusDevices } from "./ModbusDevices.tsx";
import { ModbusTagForm } from "./ModbusTagForm.tsx";
import { changeModbus, operatorPage } from "./opcProject.ts";
import { UaReading } from "./UaReadings.tsx";

type Props = {
  source?: ModbusSource;
  status?: ModbusStatus;
  at: number;
  online: boolean;
  values: Values;
  quality?: Qualities;
  layout: Layout;
  program: Program;
  save: (patch: Partial<Project>) => Promise<void>;
  openPage: (id: string) => void;
};

const asMapping = (tag: ModbusTag) => tag as unknown as Mapping;

export function Modbus(props: Props) {
  const { status, at, online, values, quality, layout, program, save, openPage } = props;
  const source = props.source ?? emptyModbus;
  const { devices, tags } = source;
  const [editing, setEditing] = useState<{ tag?: ModbusTag; version: number }>({ version: 0 });
  const [chosen, setChosen] = useState<string>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function attempt(work: () => Promise<void>) {
    setBusy(true);
    setError("");
    try {
      await work();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const publish = (next: ModbusSource) =>
    save(changeModbus(layout, source, parseModbus(next), program));
  const edit = (tag?: ModbusTag) => setEditing(({ version }) => ({ tag, version: version + 1 }));

  return (
    <fieldset className="ua stack" aria-label="Modbus TCP configuration" disabled={!online || busy}>
      <ModbusDevices
        source={source}
        status={status}
        at={at}
        online={online}
        attempt={attempt}
        publish={publish}
      />
      <ErrorText as="p" banner>
        {error}
      </ErrorText>
      <div className="ua-split">
        <section className="card">
          <CardHead icon={Tags} title="Modbus tags" count={`${tags.length} / ${modbusTagLimit}`}>
            <button
              className="btn primary"
              disabled={
                !tags.length || tags.length > limits.widgets || layout.pages.length >= limits.pages
              }
              onClick={() =>
                void attempt(async () => {
                  const page = operatorPage(layout, tags.map(asMapping), "Modbus");
                  await save({ layout: { ...layout, pages: [...layout.pages, page] } });
                  openPage(page.id);
                })
              }
            >
              <MonitorPlay />
              Generate operator page ({tags.length})
            </button>
          </CardHead>
          {!tags.length && (
            <Empty>
              {devices.length
                ? "Add a tag for each value you want to show. The device's manual lists the addresses."
                : "Save a device first. Then add a tag for each value you want to show."}
            </Empty>
          )}
          {tags.map((tag) => (
            <div className="setting modbus-tag" key={tag.id}>
              <span>
                {tag.label}
                {tag.writable && <span className="badge">HMI WRITES</span>}
                <small>
                  {devices.length > 1 &&
                    `${devices.find((item) => item.id === tag.device)?.name}: `}
                  {tag.table} {tag.address}
                  {tag.bit !== undefined && `, bit ${tag.bit}`} (
                  {manualAddress(tag.table, tag.address)})
                  {tag.type === "number" && ` · ${tag.format} · ${tag.min}–${tag.max} ${tag.unit}`}
                </small>
              </span>
              <UaReading
                tag={asMapping(tag)}
                value={values[tag.id]}
                quality={status?.devices?.[tag.device] ? quality?.[tag.id] : undefined}
              />
              <div className="row">
                <button className="btn" aria-label={`Edit ${tag.label}`} onClick={() => edit(tag)}>
                  <Pencil />
                </button>
                <button
                  className="btn danger"
                  aria-label={`Remove ${tag.label}`}
                  onClick={() =>
                    void attempt(async () => {
                      const next = { ...source, tags: tags.filter((item) => item !== tag) };
                      changeModbus(layout, source, next, program);
                      if (!confirm(`Remove “${tag.label}” from the station?`)) return;
                      await publish(next);
                      if (editing.tag === tag) edit();
                    })
                  }
                >
                  <Trash2 />
                </button>
              </div>
            </div>
          ))}
        </section>
        {devices.length > 0 && (
          <ModbusTagForm
            key={`${editing.version} ${devices.map((item) => item.id).join()}`}
            devices={devices}
            chosen={chosen}
            tag={editing.tag}
            clear={() => edit()}
            submit={async (tag) => {
              if (editing.tag && !tags.includes(editing.tag))
                throw new Error("Tags changed. Select the tag again to edit it.");
              const next = editing.tag
                ? tags.map((item) => (item === editing.tag ? tag : item))
                : [...tags, tag];
              await publish({ ...source, tags: next });
              setChosen(tag.device);
              edit();
            }}
          />
        )}
      </div>
    </fieldset>
  );
}
