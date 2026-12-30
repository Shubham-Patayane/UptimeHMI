import { Pencil, Play, Trash2 } from "lucide-react";
import { stamp } from "@uptimehmi/model/time.ts";
import type { EventScript, ScriptStatus } from "@uptimehmi/model/virtual.ts";
import { Row } from "../../components/RowTable.tsx";
import { count, describe } from "./scriptModel.ts";

function Status({ status }: { status?: ScriptStatus }) {
  if (!status) return <small className="logic-status">No status yet</small>;
  const { running, result, message, lastRun, nextRun, runs } = status;
  if (!running && !result && !message && !nextRun)
    return <span className="logic-status">Not run yet</span>;
  return (
    <div className="logic-status" data-result={running ? "running" : (result ?? "idle")}>
      <b>
        {running ? "Running" : result ? result[0].toUpperCase() + result.slice(1) : "Not run yet"}
      </b>
      {message && <small>{message}</small>}
      {lastRun ? (
        <small>
          Last {stamp(lastRun)} · {runs} run{runs === 1 ? "" : "s"}
        </small>
      ) : null}
      {nextRun ? <small>Next {stamp(nextRun)}</small> : null}
    </div>
  );
}

type Props = {
  script: EventScript;
  status?: ScriptStatus;
  /** The station cannot be reached, or it is still handling the last click on this script. */
  waiting: boolean;
  /** Another script is being edited. */
  busy: boolean;
  /** The other machine that runs the scripts now. */
  runsOn?: string;
  /** Actions this person may not use are left out. */
  onArm?: (enabled: boolean) => void;
  onRun?: () => void;
  onEdit?: () => void;
  onRemove?: () => void;
};

/** One script: what starts it, how the last run went, and buttons to arm, run, edit and remove it. */
export function ScriptRow({
  script,
  status,
  waiting,
  busy,
  runsOn,
  onArm,
  onRun,
  onEdit,
  onRemove,
}: Props) {
  const actions = count(script.actions);
  const state = script.enabled ? "Enabled" : "Disabled";
  return (
    <Row>
      <div>
        <b>{script.name}</b>
        <small>
          {actions} action{actions === 1 ? "" : "s"}
        </small>
      </div>
      <div className="logic-trigger">
        {describe(script.trigger)}
        {script.condition && <small>Only when {script.condition}</small>}
      </div>
      <Status status={status} />
      <div className="logic-state">
        {onArm ? (
          <label className="logic-toggle">
            <input
              type="checkbox"
              aria-label={`Enable ${script.name}`}
              checked={script.enabled}
              disabled={waiting}
              onChange={(e) => onArm(e.target.checked)}
            />
            {state}
          </label>
        ) : (
          state
        )}
      </div>
      <div className="row logic-buttons">
        {onRun && (
          <button
            className="btn"
            disabled={waiting || !!runsOn}
            title={runsOn && `The scripts run on ${runsOn} now`}
            onClick={onRun}
          >
            <Play />
            Run now
          </button>
        )}
        {onEdit && (
          <button
            className="btn"
            aria-label={`Edit ${script.name}`}
            disabled={busy}
            onClick={onEdit}
          >
            <Pencil />
          </button>
        )}
        {onRemove && (
          <button
            className="btn danger"
            aria-label={`Remove ${script.name}`}
            disabled={busy}
            onClick={() => {
              if (confirm(`Remove “${script.name}”? A run in progress is cancelled.`)) onRemove();
            }}
          >
            <Trash2 />
          </button>
        )}
      </div>
    </Row>
  );
}
