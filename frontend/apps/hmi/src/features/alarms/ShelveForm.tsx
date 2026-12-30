import { useState } from "react";
import { BellOff } from "lucide-react";
import { parseShelve, shelveMinutes, type ShelveMinutes } from "@uptimehmi/model/alarms.ts";
import { FormButtons } from "../../components/FormButtons.tsx";
import { ErrorText } from "../../components/ErrorText.tsx";

const spans: Record<string, string> = {
  15: "15 min",
  60: "1 h",
  480: "8 h",
  null: "Until unshelved",
};

type Props = {
  label: string;
  cancel: () => void;
  shelve: (minutes: ShelveMinutes, reason: string) => Promise<void>;
};

export function ShelveForm({ label, cancel, shelve }: Props) {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <form
      className="file card-form alarm-form alarm-shelve"
      onSubmit={async (e) => {
        e.preventDefault();
        setError("");
        const data = new FormData(e.currentTarget);
        const span = String(data.get("minutes"));
        setBusy(true);
        try {
          const { minutes, reason } = parseShelve(
            span === "null" ? null : Number(span),
            data.get("reason"),
          );
          await shelve(minutes, reason);
        } catch (err) {
          setError((err as Error).message);
        } finally {
          setBusy(false);
        }
      }}
    >
      <fieldset disabled={busy} className="alarm-editor">
        <div className="alarm-fields">
          <label>
            Shelve {label} for
            <select name="minutes" defaultValue="60">
              {shelveMinutes.map((minutes) => (
                <option key={String(minutes)} value={String(minutes)}>
                  {spans[String(minutes)]}
                </option>
              ))}
            </select>
          </label>
          <label>
            Reason
            <input
              autoFocus
              name="reason"
              required
              maxLength={120}
              placeholder="Why is this alarm suppressed?"
            />
          </label>
        </div>
        <small>
          A shelved alarm neither raises nor notifies. Shelving ends its active occurrence.
        </small>
        <ErrorText>{error}</ErrorText>
        <FormButtons submit="Shelve" icon={BellOff} onCancel={cancel} />
      </fieldset>
    </form>
  );
}
