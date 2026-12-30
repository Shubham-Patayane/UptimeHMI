import type { CSSProperties } from "react";
import type { Tag, Value } from "@uptimehmi/model/tags.ts";
import { formatValue } from "../../layout/format.ts";
import { StatePill } from "../symbols/chrome.tsx";
import { SchematicArt, type SchematicKind } from "./schematicArt.tsx";
import "../../css/schematic.css";

const words: Partial<Record<SchematicKind, readonly [on: string, off: string]>> = {
  shutoffvalve: ["Open", "Closed"],
  nonreturnvalve: ["Flow", "No flow"],
  strainer: ["In service", "Idle"],
  radiator: ["Heating", "Idle"],
  plateexchanger: ["In service", "Idle"],
};

/** One piece of equipment from the Schematic group, with its state or reading. */
export function Schematic({ kind, tag, value }: { kind: SchematicKind; tag?: Tag; value?: Value }) {
  const numeric = tag?.type === "number" && typeof value === "number" && Number.isFinite(value);
  const live = numeric || (tag?.type === "boolean" && typeof value === "boolean");
  const span = tag ? tag.max - tag.min : 0;
  const level =
    numeric && tag && span ? Math.min(1, Math.max(0, (value - tag.min) / span)) : value ? 1 : 0;
  const on = numeric && tag ? value > tag.min : live && value === true;
  const inside = kind === "buffertank" || kind === "hopper";
  const [running, stopped] = words[kind] ?? ["Running", "Stopped"];
  const reading = numeric && tag && (
    <>
      {formatValue(tag, value)}
      <small>{tag.unit}</small>
    </>
  );
  return (
    <div
      className="sb-line"
      data-kind={kind}
      data-on={on}
      data-signal={live}
      style={{ "--open": live ? level : 0 } as CSSProperties}
    >
      <div className="sb-line-drawing">
        <SchematicArt
          kind={kind}
          level={live ? level : 0}
          layered={live && /^(°[CF]|K)$/.test(tag?.unit ?? "")}
        />
        {inside && numeric && <span className="sb-line-value sb-line-badge">{reading}</span>}
      </div>
      {!live ? (
        <span className="sb-note">No signal</span>
      ) : !numeric ? (
        <StatePill on={on}>{on ? running : stopped}</StatePill>
      ) : (
        !inside && <span className="sb-line-value">{reading}</span>
      )}
    </div>
  );
}
