import { Calculator, FlaskConical, Network, Share2 } from "lucide-react";
import {
  plcLabel,
  tagEndpoint,
  type Mapping,
  type Source,
  type UaStatus,
} from "@uptimehmi/model/opc.ts";
import { tags, type Qualities, type Tag, type Values } from "@uptimehmi/model/tags.ts";
import { Reading, UaReading, UaState } from "../opc/UaReadings.tsx";
import { Control, type Write } from "./Control.tsx";
import { TagCard } from "./TagCard.tsx";
import type { TagRow } from "./TagTable.tsx";
import { opcLabel } from "@uptimehmi/screens/TagOptions.tsx";

type Props = {
  source: Source;
  status?: UaStatus;
  at: number;
  online: boolean;
  values: Values;
  write?: Write;
  /** Why manual PLC writes are blocked (a client PC hosts a run), "" when allowed. */
  plcLock?: string;
  canEdit: boolean;
  /** Virtual tags, calculated on the station. */
  calc?: Tag[];
  /** Tags taken from other projects of the server. */
  shared?: Tag[];
  quality?: Qualities;
  modbus?: Mapping[];
  modbusStatus?: UaStatus;
  /** Device names by ID, given when there are several. */
  modbusDevices?: Record<string, string>;
};

export function TagMonitor({
  source,
  status,
  at,
  online,
  values,
  write,
  plcLock = "",
  canEdit,
  calc = [],
  shared = [],
  quality,
  modbus = [],
  modbusStatus,
  modbusDevices = {},
}: Props) {
  const writes = (tag: Tag) => tag.writable && values[tag.id] !== undefined;
  const plcRow = (tag: Mapping, fault?: string, device?: string): TagRow => ({
    tag,
    address: device ? `${device} · ${tag.node}` : tag.node,
    reading: (
      <UaReading tag={tag} value={values[tag.id]} fault={fault} quality={quality?.[tag.id]} />
    ),
    control: writes(tag) && (
      <Control values={values} tag={tag} write={plcLock ? undefined : write} lock={plcLock} />
    ),
  });
  const plcOf = (tag: Mapping) =>
    source.endpoints?.length ? plcLabel(source, tagEndpoint(tag, source.endpoint)) : undefined;
  const readOnly = (list: Tag[]) => (list.some((tag) => tag.writable) ? "" : " · Read only");
  const manageSource = canEdit ? { href: "#opc", label: "Manage source" } : undefined;
  return (
    <div className="stack">
      {(source.tags.length > 0 || canEdit) && (
        <TagCard
          icon={Network}
          title={`${opcLabel(source)}${readOnly(source.tags)}`}
          note={<UaState status={status} online={online} at={at} />}
          manage={manageSource}
          rows={source.tags.map((tag) => plcRow(tag, status?.faults[tag.id], plcOf(tag)))}
          empty="Map a variable in PLC connection to see it here."
        />
      )}
      {modbus.length > 0 && (
        <TagCard
          icon={Network}
          title={`Modbus${readOnly(modbus)}`}
          note={<UaState status={modbusStatus} online={online} at={at} />}
          manage={manageSource}
          rows={modbus.map((tag) =>
            plcRow(
              tag,
              modbusStatus?.faults[tag.id],
              modbusDevices[(tag as { device?: string }).device ?? ""],
            ),
          )}
        />
      )}
      <TagCard
        icon={FlaskConical}
        title="Simulator"
        note={<small>Manual controls affect the simulator only</small>}
        rows={tags.map((tag) => ({
          tag,
          address: tag.id,
          reading: <Reading tag={tag} value={values[tag.id]} />,
          control: writes(tag) && <Control values={values} tag={tag} write={write} />,
        }))}
      />
      {shared.length > 0 && (
        <TagCard
          icon={Share2}
          title="Other projects"
          note={<small>Shared tags · read only</small>}
          manage={manageSource}
          rows={shared.map((tag) => ({
            tag,
            address: tag.id,
            reading: <UaReading tag={tag} value={values[tag.id]} quality={quality?.[tag.id]} />,
          }))}
        />
      )}
      {calc.length > 0 && (
        <TagCard
          icon={Calculator}
          title="Calc"
          note={<small>Virtual tags · read only</small>}
          manage={canEdit ? { href: "#logic", label: "Manage logic" } : undefined}
          rows={calc.map((tag) => ({
            tag,
            address: tag.id,
            reading:
              values[tag.id] === undefined ? (
                <strong className="mono danger">Unavailable</strong>
              ) : (
                <Reading tag={tag} value={values[tag.id]} />
              ),
          }))}
        />
      )}
    </div>
  );
}
