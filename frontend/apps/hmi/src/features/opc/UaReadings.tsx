import type { UaStatus } from "@uptimehmi/model/opc.ts";
import type { Quality, Tag, Value } from "@uptimehmi/model/tags.ts";
import { formatValue } from "@uptimehmi/screens/layout/format.ts";
import { time } from "@uptimehmi/model/time.ts";
import { plcState } from "./plcState.ts";
import "./opc.css";

export function UaState({
  status,
  at,
  online,
}: {
  status?: UaStatus;
  at: number;
  online: boolean;
}) {
  if (!online || !status) return <small>Source status unavailable</small>;
  const { state, lastRead } = status;
  const plcs = Object.values(status.plcs ?? {});
  const up = plcs.filter((plc) => plc.state === "online").length;
  const age = lastRead && Math.max(0, Math.round((at - lastRead) / 1000));
  return (
    <div className="row">
      <small>{lastRead ? `Last read ${time(lastRead)} · ${age}s ago` : "No reads yet"}</small>
      <span className={`live ua-${state}`}>
        {up && up < plcs.length ? `${up} of ${plcs.length} online` : plcState(state)}
      </span>
    </div>
  );
}

export function UaReading({
  tag,
  value,
  fault,
  quality,
}: {
  tag: Tag;
  value?: Value;
  fault?: string;
  quality?: Quality;
}) {
  if (fault) return <span className="danger">{fault}</span>;
  if (quality && (!quality.good || quality.stale)) {
    return <span className="danger">{quality.stale ? "Stale" : quality.status}</span>;
  }
  if (typeof value !== tag.type) return <small>No signal</small>;
  return <Reading tag={tag} value={value} />;
}

/** A value at display precision. Pointing at a number shows every digit the station holds. */
export function Reading({ tag, value }: { tag: Tag; value: Value | undefined }) {
  if (value === undefined) return <small>No signal</small>;
  return (
    <strong className="mono" title={typeof value === "number" ? String(value) : undefined}>
      {typeof value === "string" ? value : formatValue(tag, value)}{" "}
      <span className="unit">{tag.unit}</span>
    </strong>
  );
}
