import { useEffect, useState } from "react";
import { CardHead } from "../../components/CardHead.tsx";
import { MonitorDown, Settings2 } from "lucide-react";
import type { User } from "@uptimehmi/model/protocol.ts";
import type { Tag } from "@uptimehmi/model/tags.ts";
import { Empty } from "../../components/Empty.tsx";
import { ClientAppUnreachable, savedClientApp } from "../../clientApp.ts";
import { CheckRow } from "./CheckRow.tsx";
import { LogFields } from "./LogFields.tsx";
import { OpenFromApp } from "./OpenFromApp.tsx";
import { PcLogStatus } from "./PcLogStatus.tsx";
import { SaveLogging } from "./SaveLogging.tsx";
import {
  callLogger,
  defaultSettings,
  type LoggerStatus,
  type LogSettings,
  plcWarning,
  rateWarnings,
  requestGrant,
  settingsProblem,
} from "./logging.ts";

type Props = { project: string; signals: Tag[]; opcIds: string[]; user: User };

/** Logging on the PC this browser runs on, done by the app there. */
export function PcLogging({ project, signals, opcIds, user }: Props) {
  const [address] = useState(savedClientApp);
  const [status, setStatus] = useState<LoggerStatus>();
  const [draft, setDraft] = useState<LogSettings>();
  const [unreachable, setUnreachable] = useState("");
  const [message, setMessage] = useState("");
  const [saving, setSaving] = useState(false);
  const canConfigure = user.role !== "viewer";

  useEffect(() => {
    if (!address) return;
    let disposed = false;
    const poll = () =>
      void callLogger<LoggerStatus>(address, `/status?project=${project}`)
        .then((next) => {
          if (disposed) return;
          setStatus(next);
          setUnreachable("");
          setDraft((old) => old ?? next.config ?? defaultSettings(next.defaultDirectory));
        })
        .catch((error) => {
          if (disposed) return;
          if (error instanceof ClientAppUnreachable) setUnreachable(error.message);
          else setMessage((error as Error).message);
        });
    poll();
    const timer = window.setInterval(poll, 2000);
    return () => {
      disposed = true;
      clearInterval(timer);
    };
  }, [address, project]);

  if (!address || unreachable || !status || !draft)
    return (
      <section className="card">
        <CardHead icon={MonitorDown} title="Log on this PC" />
        <OpenFromApp />
        {unreachable && <p className="datalog-note danger">{unreachable}</p>}
        {address && !unreachable && !status && <Empty>Contacting the client app…</Empty>}
      </section>
    );

  const edit = (patch: Partial<LogSettings>) => setDraft({ ...draft, ...patch });
  const problem = settingsProblem(draft);
  const running = status.config?.enabled ? status.config.rate : null;
  const fromPlc = draft.source === "plc";
  const plc = fromPlc ? plcWarning(draft.tags, opcIds) : null;
  const warnings = [
    ...(plc ? [plc] : []),
    ...rateWarnings(
      draft.rate,
      fromPlc ? draft.tags.filter((id) => opcIds.includes(id)) : draft.tags,
      opcIds,
      status.sources,
      running,
    ),
  ];
  const locked = !canConfigure || saving;
  async function save() {
    if (!status || !draft || !address) return;
    setSaving(true);
    setMessage("");
    try {
      const grant = await requestGrant(project, status.client);
      const next = await callLogger<LoggerStatus>(address, `/config?project=${project}`, {
        config: draft,
        grant,
      });
      setStatus(next);
      setDraft(next.config ?? draft);
      setMessage("Saved. This PC applies the new logging settings now.");
    } catch (error) {
      setMessage((error as Error).message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <PcLogStatus status={status} />
      <section className="card">
        <CardHead icon={Settings2} title="Logging settings on this PC">
          {!canConfigure && (
            <small className="danger">Operator access is required to change logging.</small>
          )}
        </CardHead>
        <fieldset className="datalog-form" disabled={locked}>
          <CheckRow checked={draft.enabled} onChange={(checked) => edit({ enabled: checked })}>
            Log the selected signals on this PC
          </CheckRow>
          <label className="row">
            Read values from
            <select
              value={draft.source}
              onChange={(e) => edit({ source: e.target.value as LogSettings["source"] })}
            >
              <option value="server">The server (all signals)</option>
              <option value="plc">The PLC, directly from this PC</option>
            </select>
          </label>
          {fromPlc && (
            <small>
              Keeps logging while the server is unreachable. Only OPC UA signals are logged. The PLC
              must trust this PC’s certificate, the same one sequence hosting uses, and the server
              must approve the PLC’s endpoint.
            </small>
          )}
          <LogFields draft={draft} edit={edit} signals={signals} opcIds={opcIds} />
          <label className="row datalog-folder">
            Folder on this PC
            <input
              value={draft.directory}
              onChange={(e) => edit({ directory: e.target.value })}
              spellCheck={false}
            />
          </label>
          <CheckRow checked={draft.sync} onChange={(checked) => edit({ sync: checked })}>
            Also send logged data to the server
          </CheckRow>
          <small>
            When off, the server stores none of this data. When on, it keeps a copy for this PC and
            project, sent on the server’s sync schedule.
          </small>
          <SaveLogging
            label={saving ? "Saving…" : "Save logging settings"}
            warnings={warnings}
            problem={problem}
            message={message}
            save={() => void save()}
          />
        </fieldset>
      </section>
    </>
  );
}
