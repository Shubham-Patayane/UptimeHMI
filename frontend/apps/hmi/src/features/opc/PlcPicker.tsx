import { plcLabel, sourceEndpoints, type Source } from "@uptimehmi/model/opc.ts";

type Props = { source: Source; plc: string; pick: (url: string) => void };

/** Chooses which of the project's PLCs to browse and to add variables from. */
export function PlcPicker({ source, plc, pick }: Props) {
  return (
    <section className="card">
      <label className="plc-pick">
        <b>Add tags from</b>
        <select value={plc} onChange={(e) => pick(e.target.value)}>
          {sourceEndpoints(source).map((url) => (
            <option key={url} value={url}>
              {plcLabel(source, url)}
            </option>
          ))}
        </select>
      </label>
    </section>
  );
}
