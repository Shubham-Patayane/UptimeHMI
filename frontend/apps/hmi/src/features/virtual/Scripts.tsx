import { useEffect, useState } from "react";
import { CardHead } from "../../components/CardHead.tsx";
import { Plus, ScrollText } from "lucide-react";
import type { Tag } from "@uptimehmi/model/tags.ts";
import { virtualLimits, type EventScript, type ScriptStatus } from "@uptimehmi/model/virtual.ts";
import { api } from "@uptimehmi/station-client/connection.ts";
import { newId } from "@uptimehmi/model/newId.ts";
import { Empty } from "../../components/Empty.tsx";
import { RowTable } from "../../components/RowTable.tsx";
import { newAction, newTrigger } from "./scriptModel.ts";
import { ScriptEditor } from "./ScriptEditor.tsx";
import { ScriptRow } from "./ScriptRow.tsx";

type Props = {
  scripts: EventScript[];
  /** Every tag a script may read, virtual tags included; writes go only to writable ones. */
  signals: Tag[];
  online: boolean;
  /** The other machine that runs the scripts now. */
  runsOn?: string;
  editable: boolean;
  /** Admins arm, disarm and run scripts. */
  canArm: boolean;
  save: (scripts: EventScript[]) => Promise<void>;
  notify: (message: string) => void;
};

/** The event scripts of the project and the state of each one. */
export function Scripts({
  scripts,
  signals,
  online,
  runsOn,
  editable,
  canArm,
  save,
  notify,
}: Props) {
  const [editing, edit] = useState<{ script: EventScript; fresh: boolean }>();
  const [statuses, setStatuses] = useState<ScriptStatus[]>([]);
  const [busy, setBusy] = useState("");
  useEffect(() => {
    let disposed = false;
    const poll = () =>
      void api<ScriptStatus[]>("scripts")
        .then((list) => {
          if (!disposed) setStatuses(list);
        })
        .catch(() => {});
    poll();
    const timer = window.setInterval(poll, 2000);
    return () => {
      disposed = true;
      clearInterval(timer);
    };
  }, []);
  async function act(script: EventScript, path: string, body: unknown, done: string) {
    setBusy(script.id);
    try {
      await api(`scripts/${encodeURIComponent(script.id)}/${path}`, body);
      notify(done);
      setStatuses(await api<ScriptStatus[]>("scripts"));
    } catch (error) {
      notify((error as Error).message);
    } finally {
      setBusy("");
    }
  }
  const create = (): EventScript => ({
    id: newId(),
    name: `Script ${scripts.length + 1}`,
    enabled: false,
    trigger: newTrigger("interval", signals),
    condition: "",
    actions: [newAction("log", [])],
  });
  return (
    <section className="card logic">
      <CardHead
        icon={ScrollText}
        title="Event scripts"
        count={scripts.length}
        note={
          <>
            Run on {runsOn ?? "the station"} · one run at a time per script; triggers during a run
            are skipped
          </>
        }
      >
        {editable && (
          <button
            className="btn primary"
            disabled={!!editing || scripts.length >= virtualLimits.scripts}
            onClick={() => edit({ script: create(), fresh: true })}
          >
            <Plus />
            Add script
          </button>
        )}
      </CardHead>
      {editing && (
        <ScriptEditor
          key={editing.script.id}
          {...editing}
          scripts={scripts}
          signals={signals}
          cancel={() => edit(undefined)}
          publish={save}
        />
      )}
      {!scripts.length && !editing && (
        <Empty>No scripts. Add one to react to tag changes, edges or a schedule.</Empty>
      )}
      {scripts.length > 0 && (
        <RowTable className="logic-scripts" columns={["Script", "Runs", "Last run", "State", ""]}>
          {scripts.map((script) => (
            <ScriptRow
              key={script.id}
              script={script}
              status={statuses.find((s) => s.id === script.id)}
              waiting={!online || busy === script.id}
              busy={!!editing}
              runsOn={runsOn}
              onArm={
                canArm
                  ? (enabled) =>
                      void act(
                        script,
                        "enabled",
                        { enabled },
                        `${script.name} ${enabled ? "enabled" : "disabled"}`,
                      )
                  : undefined
              }
              onRun={
                canArm ? () => void act(script, "run", {}, `Started ${script.name}`) : undefined
              }
              onEdit={editable ? () => edit({ script, fresh: false }) : undefined}
              onRemove={
                editable
                  ? () => void save(scripts.filter((s) => s !== script)).catch(() => {})
                  : undefined
              }
            />
          ))}
        </RowTable>
      )}
    </section>
  );
}
