import { useState, type FormEvent } from "react";
import { History, Radio } from "lucide-react";
import type { Sample } from "@uptimehmi/model/records.ts";
import { api } from "@uptimehmi/station-client/connection.ts";

export type Archive = { rows: Sample[]; end: number };

type Props = {
  /** The chart shows recorded data now. */
  recorded: boolean;
  /** Recorded samples to show, or null to follow the live data again. */
  onArchive: (archive: Archive | null) => void;
};

/** Picks a moment in the past to show, or goes back to live data. */
export function TrendQuery({ recorded, onArchive }: Props) {
  const [error, setError] = useState("");
  const query = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const end = new Date(String(new FormData(e.currentTarget).get("end"))).getTime();
    try {
      onArchive({ rows: await api<Sample[]>(`history?end=${end}`), end });
      setError("");
    } catch {
      setError("Could not load history");
    }
  };
  return (
    <>
      <form className="row" onSubmit={(e) => void query(e)}>
        <label>
          Ending at <input aria-label="End time" type="datetime-local" name="end" required />
        </label>
        <button className="btn">
          <History />
          Query
        </button>
      </form>
      {recorded && (
        <button type="button" className="btn" onClick={() => onArchive(null)}>
          <Radio />
          Go live
        </button>
      )}
      {error && <span role="alert">{error}</span>}
    </>
  );
}
