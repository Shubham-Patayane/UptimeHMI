import { useCallback, useEffect, useState } from "react";
import { Download, RefreshCw, Trash2 } from "lucide-react";
import { stamp } from "@uptimehmi/model/time.ts";
import { api, SignedOut } from "@uptimehmi/station-client/connection.ts";
import { Empty } from "../../components/Empty.tsx";
import { ErrorText } from "../../components/ErrorText.tsx";
import { PageTitle, type PageName } from "../../components/PageTitle.tsx";

type Entry = {
  at: string;
  event: string;
  user?: string | null;
  role?: string | null;
  address?: string | null;
  /** The deleted file, on a `log-deleted` entry. */
  file?: string;
  /** The deleted project, on a `project-deleted` entry. */
  project?: string;
};
type Log = { files: { name: string; size: number }[]; file: string; entries: Entry[] };

const events: Record<string, string> = {
  "signed-in": "Signed in",
  "signed-out": "Signed out",
  refused: "Wrong name or password",
  "log-deleted": "Deleted a log file",
  "project-deleted": "Deleted project",
};
const size = (bytes: number) =>
  bytes < 1024 * 1024
    ? `${Math.max(1, Math.round(bytes / 1024))} KB`
    : `${(bytes / (1024 * 1024)).toFixed(1)} MB`;

/** Who signed in and out. Only admins get to see it, and the server checks that too. */
export function SignInLog({ title, text, expire }: PageName & { expire: () => void }) {
  const [log, setLog] = useState<Log>();
  const [error, setError] = useState("");
  const run = useCallback(
    async (work: Promise<Log>) => {
      try {
        setLog(await work);
        setError("");
      } catch (e) {
        if (e instanceof SignedOut) expire();
        else setError((e as Error).message);
      }
    },
    [expire],
  );
  const open = useCallback(
    (file = "") => run(api<Log>(`sign-ins${file && `?file=${file}`}`)),
    [run],
  );
  useEffect(() => void open(), [open]);

  return (
    <>
      <PageTitle title={title} text={text} />
      <section className="card users-panel" aria-label={title}>
        <div className="row users-head">
          <p>Only admins can see or delete this. A new file starts every 5 MB.</p>
        </div>
        {log && log.files.length > 0 && (
          <div className="row sign-ins-files">
            <select
              aria-label="Log file"
              value={log.file}
              onChange={(e) => void open(e.target.value)}
            >
              {log.files.map(({ name, size: bytes }, i) => (
                <option key={name} value={name}>
                  {name} ({size(bytes)}
                  {i === 0 && ", current"})
                </option>
              ))}
            </select>
            <button className="btn" onClick={() => void open(log.file)}>
              <RefreshCw />
              Refresh
            </button>
            <a className="btn" href={`/api/sign-ins/${log.file}`} download>
              <Download />
              Download
            </a>
            <button
              className="btn remove"
              onClick={() => {
                if (
                  confirm(
                    `Delete ${log.file} for good? Download it first if you may need it. The log will show that you deleted it.`,
                  )
                )
                  void run(api<Log>(`sign-ins/${log.file}`, undefined, "DELETE"));
              }}
            >
              <Trash2 />
              Delete file
            </button>
          </div>
        )}
        {log &&
          (log.entries.length ? (
            <div className="sign-ins" role="region" aria-label="Sign-ins" tabIndex={0}>
              <table className="users-table">
                <thead>
                  <tr>
                    <th>Time</th>
                    <th>User</th>
                    <th>Role</th>
                    <th>What</th>
                    <th>From</th>
                  </tr>
                </thead>
                <tbody>
                  {log.entries.map((entry, i) => (
                    <tr key={i}>
                      <td className="mono">{stamp(Date.parse(entry.at))}</td>
                      <td className="mono">{entry.user ?? "Unknown name"}</td>
                      <td>
                        {entry.role && (
                          <span className={`role-badge ${entry.role}`}>{entry.role}</span>
                        )}
                      </td>
                      <td className={entry.event === "refused" ? "danger" : undefined}>
                        {events[entry.event] ?? entry.event}
                        {entry.file && ` ${entry.file}`}
                        {entry.project && ` ${entry.project}`}
                      </td>
                      <td className="mono">{entry.address}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <Empty>Nobody has signed in yet.</Empty>
          ))}
        {log && log.entries.length >= 200 && (
          <small>The latest 200 entries are shown. Download the file to see all of them.</small>
        )}
        <ErrorText as="div">{error}</ErrorText>
      </section>
    </>
  );
}
