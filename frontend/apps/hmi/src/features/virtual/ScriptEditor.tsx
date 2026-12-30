import { useState } from "react";
import { Save } from "lucide-react";
import type { Tag } from "@uptimehmi/model/tags.ts";
import { parseScripts, virtualLimits, type EventScript } from "@uptimehmi/model/virtual.ts";
import { FormButtons } from "../../components/FormButtons.tsx";
import { ErrorText } from "../../components/ErrorText.tsx";
import { ActionList } from "./ActionList.tsx";
import { count } from "./scriptModel.ts";
import { TriggerFields } from "./TriggerFields.tsx";

export function ScriptEditor({
  script,
  fresh,
  scripts,
  signals,
  cancel,
  publish,
}: {
  script: EventScript;
  fresh: boolean;
  scripts: EventScript[];
  signals: Tag[];
  cancel: () => void;
  publish: (scripts: EventScript[]) => Promise<void>;
}) {
  const [draft, setDraft] = useState(script);
  const [busy, setBusy] = useState(false);
  const next = fresh ? [...scripts, draft] : scripts.map((s) => (s.id === script.id ? draft : s));
  let error = "";
  try {
    parseScripts(next, signals);
  } catch (e) {
    error = (e as Error).message;
  }
  const writable = signals.filter((t) => t.writable);
  const edit = (patch: Partial<EventScript>) => setDraft((d) => ({ ...d, ...patch }));
  return (
    <form
      className="file card-form logic-form"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        try {
          await publish(parseScripts(next, signals));
          cancel();
        } catch {
          /* The shell shows why the station rejected it. */
        } finally {
          setBusy(false);
        }
      }}
    >
      <h3>{fresh ? "New script" : `Edit · ${script.name}`}</h3>
      <div className="logic-fields">
        <label>
          Name
          <input
            value={draft.name}
            maxLength={48}
            required
            onChange={(e) => edit({ name: e.target.value })}
          />
        </label>
        <label>
          Only when (optional)
          <input
            className="mono"
            value={draft.condition}
            maxLength={virtualLimits.expression}
            placeholder="e.g. !drain"
            onChange={(e) => edit({ condition: e.target.value })}
          />
        </label>
      </div>
      <TriggerFields
        trigger={draft.trigger}
        signals={signals}
        update={(trigger) => edit({ trigger })}
      />
      <ActionList
        actions={draft.actions}
        depth={0}
        writable={writable}
        room={count(draft.actions) < virtualLimits.actions}
        update={(actions) => edit({ actions })}
      />
      <ErrorText>{error}</ErrorText>
      <small>
        Writes follow the sequence rules: only writable tags, never while a sequence runs or a
        client PC locks PLC writes, each attempt in the Activity Log as script:
        {draft.name.trim() || "name"}. New scripts start disabled; an admin enables them.
      </small>
      <FormButtons submit="Publish" icon={Save} disabled={busy || !!error} onCancel={cancel} />
    </form>
  );
}
