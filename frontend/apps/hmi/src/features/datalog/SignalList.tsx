import { toggled } from "@uptimehmi/model/lists.ts";
import type { Tag } from "@uptimehmi/model/tags.ts";
import { isVirtual } from "@uptimehmi/model/virtual.ts";

type Props = {
  signals: Tag[];
  /** IDs of the ticked signals. */
  chosen: string[];
  opcIds: string[];
  onChange: (chosen: string[]) => void;
};

function sourceName(id: string, plcIds: string[]) {
  if (id.startsWith("mb_")) return "MODBUS";
  if (isVirtual({ id })) return "CALC";
  return plcIds.includes(id) ? "OPC UA" : "SIMULATOR";
}

/** The signals to log, one per row. A click anywhere on a row ticks it. */
export function SignalList({ signals, chosen, opcIds, onChange }: Props) {
  const toggle = (id: string) => onChange(toggled(chosen, id));
  const count = signals.filter((signal) => chosen.includes(signal.id)).length;
  return (
    <>
      <div className="row datalog-head">
        <b>Signals</b>
        <button type="button" className="btn" onClick={() => onChange(signals.map((s) => s.id))}>
          All
        </button>
        <button type="button" className="btn" onClick={() => onChange([])}>
          None
        </button>
        <small>
          {count} of {signals.length} selected
        </small>
      </div>
      <div className="datalog-signals">
        <div className="datalog-signal datalog-columns" aria-hidden="true">
          <span />
          <span>Signal</span>
          <span>ID</span>
          <span>Unit</span>
          <span>Source</span>
        </div>
        {signals.map((signal) => (
          <label key={signal.id} className="datalog-signal">
            <input
              type="checkbox"
              checked={chosen.includes(signal.id)}
              onChange={() => toggle(signal.id)}
            />
            <span>{signal.label}</span>
            <span className="mono">{signal.id}</span>
            <span className="mono">{signal.unit}</span>
            <span>
              <span className="badge">{sourceName(signal.id, opcIds)}</span>
            </span>
          </label>
        ))}
      </div>
    </>
  );
}
