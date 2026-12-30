import { useState } from "react";
import { ShieldCheck } from "lucide-react";
import { CardHead } from "../../components/CardHead.tsx";
import type { Mapping } from "@uptimehmi/model/opc.ts";
import {
  parseTakeover,
  takeoverRoles,
  type TakeoverRole,
  type TakeoverSettings,
} from "@uptimehmi/model/takeover.ts";

type Draft = Partial<TakeoverSettings>;

const labels: Record<TakeoverRole, string> = {
  owner: "Who is in control (PLC writes)",
  clientBeat: "Client PC heartbeat",
  serverBeat: "Server heartbeat",
  step: "Running step",
};

type SettingsProps = {
  saved: TakeoverSettings | undefined;
  mappings: Mapping[];
  save: (takeover: TakeoverSettings | undefined) => Promise<void>;
};

/** Engineers choose the PLC tags that let the server stand in for the client PC. */
export function TakeoverSettingsCard({ saved, mappings, save }: SettingsProps) {
  const [draft, setDraft] = useState<Draft>();
  const [busy, setBusy] = useState(false);
  const on = draft ?? saved;
  const numeric = mappings.filter((tag) => tag.type === "number");
  let problem = "";
  if (on) {
    try {
      parseTakeover(on, mappings);
    } catch (error) {
      problem = (error as Error).message;
    }
  }
  async function store(next: TakeoverSettings | undefined) {
    setBusy(true);
    try {
      await save(next);
      setDraft(undefined);
    } catch {
      // The shell reports rejected commands. Keep the choices.
    } finally {
      setBusy(false);
    }
  }
  const edit = (patch: Draft) => setDraft({ resume: "ask", handBack: "ask", ...on, ...patch });
  return (
    <section className="card seq-host" aria-label="Server takeover">
      <CardHead icon={ShieldCheck} title="Server takeover" count={saved ? "on" : "off"} />
      <div className="seq-host-body">
        <p>
          When the client PC dies, the server can take control of the PLC until it is back. The PLC
          decides who is in control, so its program needs four variables and a small function block.
          The guide “Let the server take over” has both.
        </p>
        {!on && (
          <button className="btn" onClick={() => edit({})}>
            Set up server takeover
          </button>
        )}
        {on && (
          <fieldset className="seq-takeover" disabled={busy}>
            {takeoverRoles.map((role) => (
              <label key={role}>
                {labels[role]}
                <select
                  value={on[role] ?? ""}
                  onChange={(e) => edit({ [role]: e.target.value || undefined })}
                >
                  <option value="">Choose a tag…</option>
                  {numeric
                    .filter((tag) => role === "owner" || tag.writable)
                    .map((tag) => (
                      <option key={tag.id} value={tag.id}>
                        {tag.label} ({tag.id})
                      </option>
                    ))}
                </select>
              </label>
            ))}
            <label>
              An interrupted sequence
              <select
                value={on.resume ?? "ask"}
                onChange={(e) => edit({ resume: e.target.value as TakeoverSettings["resume"] })}
              >
                <option value="ask">Waits until an operator continues it</option>
                <option value="auto">Continues on the server by itself</option>
              </select>
            </label>
            <label>
              When the client PC is back
              <select
                value={on.handBack ?? "ask"}
                onChange={(e) => edit({ handBack: e.target.value as TakeoverSettings["handBack"] })}
              >
                <option value="ask">An operator gives control back</option>
                <option value="auto">It takes over again by itself</option>
              </select>
            </label>
            {on.resume === "auto" && (
              <p className="seq-warning">
                The machine moves again without anyone looking at it. Use this only where that is
                safe.
              </p>
            )}
            <div className="row">
              <button
                className="btn primary"
                disabled={!draft || !!problem}
                onClick={() => void store(parseTakeover(on, mappings))}
              >
                Save takeover
              </button>
              {draft && (
                <button className="btn" onClick={() => setDraft(undefined)}>
                  Discard
                </button>
              )}
              {saved && !draft && (
                <button className="btn" onClick={() => void store(undefined)}>
                  Turn off
                </button>
              )}
              {draft && problem && <span className="seq-warning">{problem}</span>}
            </div>
          </fieldset>
        )}
      </div>
    </section>
  );
}
