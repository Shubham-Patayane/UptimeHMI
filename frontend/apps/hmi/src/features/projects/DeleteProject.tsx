import { useState } from "react";
import { Trash2 } from "lucide-react";
import { deletePhrase, type ManagedProject } from "@uptimehmi/model/managed.ts";
import { FormDialog } from "../../components/Dialog.tsx";
import { ErrorText } from "../../components/ErrorText.tsx";

/** Asks for `delete/<project name>` before a project is deleted for good. */
export function DeleteProject({
  project,
  pending,
  error,
  onDelete,
  onClose,
}: {
  project: ManagedProject;
  pending: boolean;
  error: string;
  onDelete: (confirm: string) => void;
  onClose: () => void;
}) {
  const [typed, setTyped] = useState("");
  const phrase = deletePhrase(project.name);
  const matches = typed.trim() === phrase;
  return (
    <FormDialog
      title="Delete project"
      onSubmit={() => {
        if (matches && !pending) onDelete(phrase);
      }}
      onClose={onClose}
    >
      <p>
        This deletes <b>{project.name}</b> ({project.id}) from the server for good: its screens, PLC
        connection, presets, sequences, history, alarms, reports and the data logged on this server.
        It cannot be undone.
      </p>
      <p>
        To keep a copy, cancel, start the project and use <b>Export JSON</b> on its Project page.
      </p>
      <label>
        <span>
          Type <code>{phrase}</code> to confirm
        </span>
        <input
          autoFocus
          value={typed}
          placeholder={phrase}
          autoComplete="off"
          spellCheck={false}
          onChange={(e) => setTyped(e.target.value)}
        />
      </label>
      <ErrorText>{error}</ErrorText>
      <button className="btn remove" disabled={!matches || pending}>
        <Trash2 />
        {pending ? "Deleting…" : "Delete this project"}
      </button>
    </FormDialog>
  );
}
