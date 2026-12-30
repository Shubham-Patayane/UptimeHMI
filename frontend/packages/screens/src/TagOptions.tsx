import { Fragment } from "react";
import { isModbus } from "@uptimehmi/model/modbus.ts";
import {
  demoEndpoint,
  plcLabel,
  sourceEndpoints,
  tagEndpoint,
  writesPlc,
  type Source,
} from "@uptimehmi/model/opc.ts";
import { acceptsTag, type Kind } from "@uptimehmi/model/screens.ts";
import { isShared } from "@uptimehmi/model/sharedTags.ts";
import { tags, type Tag } from "@uptimehmi/model/tags.ts";
import { isVirtual } from "@uptimehmi/model/virtual.ts";

export function opcLabel(source: Source) {
  return source.endpoint === demoEndpoint && !source.endpoints?.length ? "OPC UA demo" : "OPC UA";
}

/** Where a tag's value comes from: a calculation, another project, the PLC or the simulator. */
export function originLabel(tag: Tag, source: Source) {
  if (isVirtual(tag)) return "Calc";
  if (isShared(tag)) return "Other project";
  if (isModbus(tag)) return "Modbus";
  return "node" in tag ? opcLabel(source) : "Simulator";
}

// Marks a control whose writes reach real equipment over OPC UA.
export function PlcMark({ tag }: { tag: Tag }) {
  return writesPlc(tag) ? (
    <span
      className="plc-mark"
      title={`Writes go to the PLC over ${isModbus(tag) ? "Modbus" : "OPC UA"}`}
    >
      PLC
    </span>
  ) : null;
}

export function TagOptions({ source, kind }: { source: Source; kind?: Kind }) {
  function group(label: string, items: Tag[]) {
    const options = items.filter((tag) => !kind || acceptsTag(kind, tag));
    if (!options.length) return null;
    return (
      <optgroup label={label}>
        {options.map((t) => (
          <option key={t.id} value={t.id}>
            {t.label}
            {t.unit && ` (${t.unit})`}
            {"node" in t && ` · ${t.node}`}
          </option>
        ))}
      </optgroup>
    );
  }
  const mapped = source.tags.filter((t) => !isVirtual(t) && !isModbus(t) && !isShared(t));
  const modbus = source.tags.filter(isModbus);
  return (
    <>
      {group("Simulator", tags)}
      {sourceEndpoints(source).map((url) => {
        // With several PLCs, each has its own groups.
        const from = source.endpoints?.length ? plcLabel(source, url) : opcLabel(source);
        const own = mapped.filter((t) => tagEndpoint(t, source.endpoint) === url);
        return (
          <Fragment key={url}>
            {group(
              `${from} · PLC writes`,
              own.filter((t) => t.writable),
            )}
            {group(
              `${from} · Read only`,
              own.filter((t) => !t.writable),
            )}
          </Fragment>
        );
      })}
      {group(
        "Modbus · PLC writes",
        modbus.filter((t) => t.writable),
      )}
      {group(
        "Modbus · Read only",
        modbus.filter((t) => !t.writable),
      )}
      {group("Other projects · Read only", source.tags.filter(isShared))}
      {group("Calc · Read only", source.tags.filter(isVirtual))}
    </>
  );
}
