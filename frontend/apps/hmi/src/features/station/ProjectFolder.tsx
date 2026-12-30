import { useCallback, useEffect, useState } from "react";
import { FolderGit2, FolderInput, FolderOutput, Save } from "lucide-react";
import { askServer } from "@uptimehmi/station-client/request.ts";
import { CardHead } from "../../components/CardHead.tsx";
import { ErrorText } from "../../components/ErrorText.tsx";
import "./station.css";

type State = {
  /** The folder on the server PC, null when the project has none. */
  folder: string | null;
  state: "off" | "waiting" | "saved" | "changed" | "unusable";
  message: string;
  /** The project changed in the app as well since both were the same. */
  both: boolean;
};

const request = (project: string, body?: unknown) =>
  askServer<State>(`/api/project-folder/${project}`, body, { timeout: 30000 });

/** A folder of the server PC that holds the project as readable files, for Git or another version control. */
export function ProjectFolder({
  project,
  canChoose,
  editable,
}: {
  project: string;
  /** Only an admin points the server at a folder. */
  canChoose: boolean;
  editable: boolean;
}) {
  const [held, setHeld] = useState<State>();
  const [path, setPath] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(
    () =>
      request(project)
        .then(setHeld)
        .catch((err) => setError((err as Error).message)),
    [project],
  );
  useEffect(() => {
    void load();
    const timer = window.setInterval(() => void load(), 4000);
    return () => clearInterval(timer);
  }, [load]);

  async function send(body: unknown) {
    setBusy(true);
    setError("");
    try {
      setHeld(await request(project, body));
      setPath("");
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const folder = held?.folder;
  const differs = held?.state === "changed" || held?.state === "unusable";
  return (
    <section className="card" aria-label="Project folder">
      <CardHead icon={FolderGit2} title="Project folder" />
      <div className="file project-folder">
        <p>
          Keep this project as readable files in a folder of the server PC, so your team can track
          it with Git. Each published change is written to <code>project.json</code> there, with the
          project's own widgets. History, users and passwords are never written.
        </p>
        {folder && (
          <div className="row">
            <FolderGit2 size={17} aria-hidden="true" />
            <code>{folder}</code>
          </div>
        )}
        {held?.state === "saved" && <p role="status">The folder is up to date.</p>}
        {held?.state === "waiting" && <p role="status">Checking the folder…</p>}
        {held?.state === "changed" && (
          <p className="danger" role="status">
            {held.both
              ? "The folder and this project were both changed. Choose which one to keep. The other version is replaced."
              : "The folder holds another version, for example after a Git pull. Load it to use it on all panels."}
          </p>
        )}
        {held?.state === "unusable" && (
          <p className="danger" role="status">
            {held.message}
          </p>
        )}
        {differs && (
          <div className="row">
            {held.state === "changed" && (
              <button
                className="btn primary"
                disabled={!editable || busy}
                onClick={() => {
                  if (
                    confirm(
                      "Replace the published project on all panels with the folder's version?",
                    )
                  )
                    void send({ action: "load" });
                }}
              >
                <FolderInput />
                Load from folder
              </button>
            )}
            <button
              className="btn"
              disabled={!editable || busy}
              onClick={() => {
                if (confirm("Replace project.json in the folder with the version published here?"))
                  void send({ action: "keep" });
              }}
            >
              <FolderOutput />
              Keep this version
            </button>
          </div>
        )}
        {held && !folder && canChoose && (
          <form
            className="row"
            onSubmit={(e) => {
              e.preventDefault();
              void send({ action: "set", folder: path });
            }}
          >
            <label>
              Folder on the server PC
              <input
                value={path}
                onChange={(e) => setPath(e.target.value)}
                maxLength={400}
                placeholder="D:\Plants\Line1"
                required
              />
            </label>
            <button className="btn" disabled={busy}>
              <Save />
              Use this folder
            </button>
          </form>
        )}
        {held && !folder && !canChoose && <p>An admin can choose a folder here.</p>}
        {folder && canChoose && (
          <div className="row">
            <button
              className="btn"
              disabled={busy}
              onClick={() => {
                if (confirm("Stop writing this project to the folder? Its files stay there."))
                  void send({ action: "remove" });
              }}
            >
              Stop using this folder
            </button>
          </div>
        )}
        <ErrorText>{error}</ErrorText>
      </div>
    </section>
  );
}
