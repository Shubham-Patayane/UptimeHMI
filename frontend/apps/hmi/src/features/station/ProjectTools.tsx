import { useState } from "react";
import { tankAlarms } from "@uptimehmi/model/alarms.ts";
import { emptySource } from "@uptimehmi/model/opc.ts";
import { saveLimit } from "@uptimehmi/model/project.ts";
import type { Project } from "@uptimehmi/model/protocol.ts";
import { Download, FolderOpen, Save } from "lucide-react";
import { CardHead } from "../../components/CardHead.tsx";
import { ErrorText } from "../../components/ErrorText.tsx";
import { FileButton } from "../../components/FileButton.tsx";
import { saveFile } from "../../download.ts";
import { SyncStatus } from "./SyncStatus.tsx";

type Props = {
  project: Project;
  editable: boolean;
  save: (next: Partial<Project>) => Promise<void>;
};

/** Renames, exports and imports the project. */
export function ProjectTools({ project, editable, save }: Props) {
  const [error, setError] = useState("");

  async function importFile(file: File) {
    setError("");
    if (file.size > saveLimit)
      return setError(`Choose a JSON file up to ${saveLimit / (1024 * 1024)} MB.`);
    try {
      const data = JSON.parse(await file.text());
      if (
        !data ||
        typeof data.name !== "string" ||
        !data.layout ||
        !data.program ||
        !Array.isArray(data.recipes)
      )
        return setError("Not a complete UptimeHMI project.");
      const question =
        "Replace the published project on all panels? Export the current project first to keep a backup.";
      if (!confirm(question)) return;
      if (project.opc && !Object.hasOwn(data, "opc")) data.opc = emptySource;
      if (!Object.hasOwn(data, "alarms")) data.alarms = tankAlarms;
      await save(data).catch(() => {});
    } catch {
      setError("Could not read the project JSON.");
    }
  }

  return (
    <section className="card">
      <CardHead icon={FolderOpen} title="Station project" />
      <div className="file">
        <form
          className="row"
          onSubmit={(e) => {
            e.preventDefault();
            void save({ name: String(new FormData(e.currentTarget).get("name")) }).catch(() => {});
          }}
        >
          <label>
            Project name
            <input
              key={project.name}
              name="name"
              maxLength={48}
              defaultValue={project.name}
              disabled={!editable}
              required
            />
          </label>
          <button className="btn" disabled={!editable}>
            <Save />
            Rename
          </button>
        </form>
        <p>
          Export the published screens, sequence, presets, alarm rules and OPC UA configuration. The
          file contains no accounts, history or live values. Importing one replaces the published
          project on all panels.
        </p>
        <div className="row">
          <button
            className="btn"
            onClick={() =>
              saveFile(
                JSON.stringify(project, null, 2),
                "uptimehmi-project.json",
                "application/json",
              )
            }
          >
            <Download />
            Export JSON
          </button>
          <FileButton
            label="Import JSON"
            accept=".json"
            disabled={!editable}
            onFile={(file) => void importFile(file)}
          />
        </div>
        <ErrorText>{error}</ErrorText>
        <SyncStatus />
      </div>
    </section>
  );
}
