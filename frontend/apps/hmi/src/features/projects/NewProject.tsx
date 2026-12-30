import { useState } from "react";
import { Play } from "lucide-react";
import type { ProjectAction } from "@uptimehmi/model/managed.ts";
import { FormDialog } from "../../components/Dialog.tsx";
import { ErrorText } from "../../components/ErrorText.tsx";

type Props = {
  disabled: boolean;
  error: string;
  /** Administrators may keep the project in a folder of their own. */
  canChooseFolder: boolean;
  onCreate: (command: ProjectAction) => void;
  onClose: () => void;
};

const idFrom = (name: string) =>
  name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 40);

/** The window that asks for the name and ID of a new project. */
export function NewProject({ disabled, error, canChooseFolder, onCreate, onClose }: Props) {
  const [id, setId] = useState("");
  // The ID follows the name until someone types an ID.
  const [customId, setCustomId] = useState(false);
  return (
    <FormDialog
      title="New project"
      onClose={onClose}
      onSubmit={(form) => {
        const data = new FormData(form);
        const folder = String(data.get("folder") ?? "").trim();
        onCreate({
          action: "create",
          name: String(data.get("name")),
          id,
          ...(folder && { folder }),
        });
      }}
    >
      <label>
        Project name
        <input
          name="name"
          autoFocus
          maxLength={48}
          required
          placeholder="Filling line 1"
          onChange={(e) => {
            if (!customId) setId(idFrom(e.target.value));
          }}
        />
      </label>
      <label>
        Permanent panel ID
        <input
          required
          value={id}
          maxLength={40}
          placeholder="filling-line-1"
          onChange={(e) => {
            setCustomId(true);
            setId(e.target.value);
          }}
        />
      </label>
      <small className="mono">
        {location.origin}/projects/{id || "panel-id"}/#screens
      </small>
      {canChooseFolder && (
        <label>
          Project folder on the server PC (optional)
          <input name="folder" maxLength={400} placeholder="D:\Plants\Line1" />
          <small>
            For version control. A folder that already holds a project.json is opened as that
            project, with the name in the file.
          </small>
        </label>
      )}
      <p>
        Starts a new simulator with its own screens, history and PLC mappings (read-only until
        writes are allowed per tag). No PLC connects automatically.
      </p>
      <ErrorText>{error}</ErrorText>
      <button className="btn primary" disabled={disabled}>
        <Play />
        Create and start
      </button>
    </FormDialog>
  );
}
