import { limits, type Program, type RunState } from "@uptimehmi/model/program.ts";
import { FileButton } from "../../components/FileButton.tsx";
import { Download, Play, RotateCcw, Save, Square } from "lucide-react";
import { saveFile } from "../../download.ts";

type Props = {
  /** The sequence as shown, with unsaved changes. */
  data: Program;
  run: RunState;
  /** The command being sent, empty when there is none. */
  pending: string;
  changed: boolean;
  /** Someone else saved the sequence while it was being edited here. */
  stale: boolean;
  error: string;
  importError: string;
  editable: boolean;
  canEdit: boolean;
  canStart: boolean;
  canStop: boolean;
  onRename: (name: string) => void;
  onDiscard: () => void;
  onImport: (file: File) => void;
  onSave: () => void;
  onStart: () => void;
  onStop: () => void;
};

function exportProgram(program: Program) {
  const slug =
    program.name
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "") || "sequence";
  saveFile(`${JSON.stringify(program, null, 2)}\n`, `${slug}.sequence.json`, "application/json");
}

/** The name of the sequence, its commands, its state and what keeps it from starting. */
export function SequenceBar({
  data,
  run,
  pending,
  changed,
  stale,
  error,
  importError,
  editable,
  canEdit,
  canStart,
  canStop,
  onRename,
  onDiscard,
  onImport,
  onSave,
  onStart,
  onStop,
}: Props) {
  const running = run.status === "running";
  return (
    <div className="card seq-bar">
      <input
        className="seq-name"
        aria-label="Sequence name"
        value={data.name}
        maxLength={limits.name}
        disabled={!editable}
        onChange={(e) => onRename(e.target.value)}
      />
      {changed && !running && (
        <button className="btn" disabled={!!pending} onClick={onDiscard}>
          <RotateCcw /> Discard
        </button>
      )}
      {canEdit && !running && (
        <FileButton
          label="Import JSON"
          accept="application/json,.json"
          disabled={!editable}
          onFile={onImport}
        />
      )}
      <button className="btn" onClick={() => exportProgram(data)}>
        <Download /> Export JSON
      </button>
      {canEdit && !running && (
        <button className="btn" disabled={!editable || !changed || !!error} onClick={onSave}>
          <Save /> {pending === "save" ? "Saving…" : "Save"}
        </button>
      )}
      <button
        className="btn primary"
        disabled={!canStart || running || !!pending || changed}
        onClick={onStart}
      >
        <Play /> Start
      </button>
      <button
        className="btn seq-stop"
        disabled={!canStop || !running || !!pending}
        onClick={onStop}
      >
        <Square /> Stop
      </button>
      <div className="seq-status" data-status={run.status} role="status">
        <strong>{run.status}</strong>
        <span>{run.message}</span>
        <span className="seq-time">
          {run.elapsed.toFixed(1)} s · {run.executed} executed
        </span>
      </div>
      {importError && (
        <div className="seq-notice seq-warning" role="alert">
          {importError}
        </div>
      )}
      {changed && !running && (
        <div className={`seq-notice ${stale || error ? "seq-warning" : ""}`} role="alert">
          {stale
            ? "The saved sequence changed. Showing the latest version. Discard your outdated draft to continue."
            : error || "Unsaved changes · Save or discard before starting."}
        </div>
      )}
      {!changed && error && (
        <div className="seq-notice seq-warning" role="alert">
          {error}
        </div>
      )}
    </div>
  );
}
