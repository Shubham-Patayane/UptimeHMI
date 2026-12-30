import { type ReactNode, useState } from "react";
import type { Mapping } from "@uptimehmi/model/opc.ts";
import { limits, parseProgram, type Program, type RunState } from "@uptimehmi/model/program.ts";
import { tags, type Tag, type Values } from "@uptimehmi/model/tags.ts";
import { ListOrdered, Pencil, Plus } from "lucide-react";
import { CardHead } from "../../components/CardHead.tsx";
import { SequenceBar } from "./SequenceBar.tsx";
import { StepActions, type Arrange } from "./StepActions.tsx";
import { StepFields } from "./StepFields.tsx";
import { StepList } from "./StepList.tsx";
import { lookup, newStep, retarget, stepNumber, type Choices } from "./sequenceModel.ts";
import "./sequences.css";

type Props = {
  program: Program;
  run: RunState;
  values: Values;
  /** OPC UA mappings: writes may target those marked writable, conditions may read any. */
  mappings: Mapping[];
  /** False while a client PC hosts the sequences: it has no simulator. */
  simulator: boolean;
  canEdit: boolean;
  canStart: boolean;
  canStop: boolean;
  host?: ReactNode;
  onSave: (program: Program) => Promise<void>;
  onStart: () => Promise<void>;
  onStop: () => Promise<void>;
};

/** The sequence editor: commands on top, the steps on the left and the selected step beside them. */
export function Sequences({
  program,
  run,
  values,
  mappings,
  simulator,
  canEdit,
  canStart,
  canStop,
  host,
  onSave,
  onStart,
  onStop,
}: Props) {
  const [draft, setDraft] = useState<{ base: string; data: Program } | null>(null);
  const [selected, setSelected] = useState(0);
  const [pending, setPending] = useState("");
  const [importError, setImportError] = useState("");
  const running = run.status === "running";
  const saved = JSON.stringify(program);
  const stale = !!draft && draft.base !== saved;
  const data = draft && !running && !stale && canEdit ? draft.data : program;
  const { steps } = data;
  const index = Math.min(steps.length - 1, running ? run.step - 1 : selected);
  const editable = canEdit && !running && !stale && !pending;
  const rules = { mappings, simulator };
  const readable: Tag[] = [...(simulator ? tags : []), ...mappings];
  const choices: Choices = { readable, writable: readable.filter((t) => t.writable) };
  const tagById = lookup([...tags, ...mappings]);
  let error = "";
  try {
    parseProgram(data, rules);
  } catch (e) {
    error = (e as Error).message;
  }

  function edit(next: Program) {
    setImportError("");
    if (editable) setDraft(JSON.stringify(next) === saved ? null : { base: saved, data: next });
  }

  async function importJson(file: File) {
    setImportError("");
    if (file.size > 256 * 1024) {
      setImportError("Import failed: file is larger than 256 KB");
      return;
    }
    try {
      const parsed: unknown = JSON.parse(await file.text());
      const next = parseProgram(parsed, rules);
      edit(next);
      setSelected(0);
    } catch (e) {
      setImportError(`Import failed: ${(e as Error).message}`);
    }
  }

  function arrange(action: Arrange) {
    const next = [...steps];
    let target = index;
    if (action === "add") {
      target = index + 1;
      next.splice(target, 0, newStep("wait", target + 1, choices));
    } else if (action === "remove") {
      next.splice(index, 1);
    } else {
      target += action === "up" ? -1 : 1;
      next.splice(index, 1);
      next.splice(target, 0, steps[index]);
    }
    edit({ ...data, steps: retarget(steps, next) });
    setSelected(Math.min(target, next.length - 1));
  }

  async function command(name: string, send: () => Promise<void>) {
    setPending(name);
    try {
      await send();
      if (name === "save") setDraft(null);
    } catch {
      // The shell reports rejected commands. Keep unsaved edits available.
    } finally {
      setPending("");
    }
  }

  return (
    <section className="seq" aria-label="Sequence editor">
      <SequenceBar
        data={data}
        run={run}
        pending={pending}
        changed={!!draft}
        stale={stale}
        error={error}
        importError={importError}
        editable={editable}
        canEdit={canEdit}
        canStart={canStart}
        canStop={canStop}
        onRename={(name) => edit({ ...data, name })}
        onDiscard={() => {
          setDraft(null);
          setImportError("");
        }}
        onImport={(file) => void importJson(file)}
        onSave={() => void command("save", () => onSave(parseProgram(data, rules)))}
        onStart={() => void command("start", onStart)}
        onStop={() => void command("stop", onStop)}
      />
      {host}
      <div className="seq-grid">
        <div className="card">
          <CardHead icon={ListOrdered} title="Steps" count={steps.length}>
            {canEdit && !running && (
              <button
                className="btn"
                disabled={!editable || steps.length >= limits.steps}
                onClick={() => arrange("add")}
              >
                <Plus /> Add after {stepNumber(index + 1)}
              </button>
            )}
          </CardHead>
          <StepList
            steps={steps}
            index={index}
            running={running}
            tagById={tagById}
            onSelect={setSelected}
          />
        </div>
        <div className="card">
          <CardHead
            icon={Pencil}
            title={`${running ? "Current step" : "Step"} ${stepNumber(index + 1)}`}
          >
            {running && <span className="seq-time">{run.stepElapsed.toFixed(1)} s</span>}
            {canEdit && !running && (
              <StepActions
                index={index}
                count={steps.length}
                editable={editable}
                arrange={arrange}
              />
            )}
          </CardHead>
          <fieldset disabled={!editable}>
            <StepFields
              steps={steps}
              index={index}
              values={values}
              choices={choices}
              tagById={tagById}
              update={(step) => edit({ ...data, steps: steps.with(index, step) })}
            />
          </fieldset>
          <div className="seq-foot">
            Run limits · {limits.executions} steps or {limits.duration / 60} minutes · PLC writes
            only to tags marked writable, each one logged · A failed write or a lost PLC connection
            fails the run, and PLC outputs keep their last value
          </div>
        </div>
      </div>
    </section>
  );
}
