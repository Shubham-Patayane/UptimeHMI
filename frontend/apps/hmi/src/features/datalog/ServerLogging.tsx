import { useEffect, useState } from "react";
import { CardHead } from "../../components/CardHead.tsx";
import { Server } from "lucide-react";
import { canEngineer, type User } from "@uptimehmi/model/protocol.ts";
import type { Tag } from "@uptimehmi/model/tags.ts";
import { stamp } from "@uptimehmi/model/time.ts";
import { CheckRow } from "./CheckRow.tsx";
import { ServerSync } from "./ServerSync.tsx";
import { SaveLogging } from "./SaveLogging.tsx";
import { LogFields } from "./LogFields.tsx";
import {
  callServer,
  defaultSettings,
  describeState,
  type LogSettings,
  rateWarnings,
  type ServerLogging as State,
  signalsProblem,
} from "./logging.ts";

type Props = { project: string; signals: Tag[]; opcIds: string[]; user: User };

/** The server's side of logging: when client PCs send their data, and logging on the server itself. */
export function ServerLogging({ project, signals, opcIds, user }: Props) {
  const [state, setState] = useState<State>();
  const [draft, setDraft] = useState<LogSettings>();
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const engineer = canEngineer(user.role);

  useEffect(() => {
    let disposed = false;
    const poll = () =>
      void callServer<State>(project, "server")
        .then((next) => {
          if (disposed) return;
          setState(next);
          setDraft(
            (old) => old ?? next.logging.config ?? { ...defaultSettings(""), enabled: false },
          );
        })
        .catch((error) => !disposed && setMessage((error as Error).message));
    poll();
    const timer = window.setInterval(poll, 3000);
    return () => {
      disposed = true;
      clearInterval(timer);
    };
  }, [project]);

  if (!state || !draft) return null;

  async function act(path: string, body: unknown, done: string) {
    setBusy(true);
    setMessage("");
    try {
      await callServer(project, path, body);
      setState(await callServer<State>(project, "server"));
      setMessage(done);
    } catch (error) {
      setMessage((error as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const { enabled, tags, rate, formats, rotation } = draft;
  const logging = state.logging;
  const running = logging.config?.enabled ? logging.config.rate : null;
  const problem = signalsProblem(draft);
  const edit = (patch: Partial<LogSettings>) => setDraft({ ...draft, ...patch });

  return (
    <>
      <ServerSync state={state} engineer={engineer} busy={busy} act={act} />
      <section className="card">
        <CardHead icon={Server} title="Logging on the server">
          <span className={logging.state === "error" ? "danger" : ""}>
            {describeState(logging, "on the server")}
          </span>
        </CardHead>
        {logging.state !== "off" && (
          <div className="setting">
            <div>
              Rows written<small>{logging.file ?? "No CSV file yet"}</small>
            </div>
            <span className="mono">
              {logging.rows} · last {logging.lastRow ? stamp(logging.lastRow) : "—"}
            </span>
          </div>
        )}
        <fieldset className="datalog-form" disabled={!engineer || busy}>
          <CheckRow checked={enabled} onChange={(checked) => edit({ enabled: checked })}>
            Log the selected signals on the server
          </CheckRow>
          <small>
            Files go to the project’s <code>datalog-server</code> folder on the server, independent
            of any PC.
          </small>
          <LogFields draft={draft} edit={edit} signals={signals} opcIds={opcIds} />
          <SaveLogging
            label="Save server logging"
            warnings={rateWarnings(rate, tags, opcIds, logging.sources, running)}
            problem={problem}
            message={message}
            save={() =>
              void act(
                "server-logging",
                { enabled, tags, rate, formats, rotation },
                "Saved. The server applies the new logging settings now.",
              )
            }
          />
        </fieldset>
      </section>
    </>
  );
}
