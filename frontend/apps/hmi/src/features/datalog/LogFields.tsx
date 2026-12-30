import { toggled } from "@uptimehmi/model/lists.ts";
import type { Tag } from "@uptimehmi/model/tags.ts";
import { formats, type LogSettings, rates, rotations } from "./logging.ts";
import { SignalList } from "./SignalList.tsx";

type Props = {
  draft: LogSettings;
  edit: (patch: Partial<LogSettings>) => void;
  signals: Tag[];
  opcIds: string[];
};

/** What is logged and how: the signals, rate, file formats and CSV rotation. */
export function LogFields({ draft, edit, signals, opcIds }: Props) {
  return (
    <>
      <SignalList
        signals={signals}
        chosen={draft.tags}
        opcIds={opcIds}
        onChange={(tags) => edit({ tags })}
      />
      <label className="row">
        Sample rate
        <select value={draft.rate} onChange={(e) => edit({ rate: Number(e.target.value) })}>
          {rates.map((rate) => (
            <option key={rate} value={rate}>
              {rate} Hz
            </option>
          ))}
        </select>
      </label>
      <div className="row">
        Save as
        {formats.map(([format, label]) => (
          <label key={format} className="row">
            <input
              type="checkbox"
              checked={draft.formats.includes(format)}
              onChange={() => edit({ formats: toggled(draft.formats, format) })}
            />
            {label}
          </label>
        ))}
      </div>
      <label className="row">
        New CSV file
        <select
          value={draft.rotation}
          disabled={!draft.formats.includes("csv")}
          onChange={(e) => edit({ rotation: Number(e.target.value) })}
        >
          {rotations.map(([minutes, label]) => (
            <option key={minutes} value={minutes}>
              {label}
            </option>
          ))}
        </select>
        <small>Boundaries are in UTC, like the timestamps.</small>
      </label>
    </>
  );
}
