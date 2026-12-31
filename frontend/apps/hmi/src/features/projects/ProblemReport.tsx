import { Download, ExternalLink } from "lucide-react";
import { PageTitle, type PageName } from "../../components/PageTitle.tsx";
import { NEW_ISSUE } from "../../links.ts";

/** A file an admin can add to a problem on GitHub. Nothing leaves the server by itself. */
export function ProblemReport({ title, text }: PageName) {
  return (
    <>
      <PageTitle title={title} text={text} />
      <section className="card users-panel text-panel" aria-label={title}>
        <p>
          The report is a ZIP file with the version, the state of the server and its projects, and
          the logs. Passwords, keys, addresses and the names of users, PCs and projects are
          replaced, for example with <code>user-1</code>.
        </p>
        <ol>
          <li>Download the report.</li>
          <li>Open the file and look through it. Tag names, for example, are still in there.</li>
          <li>Describe the problem on GitHub and drag the file into it. Everybody can read it.</li>
        </ol>
        <div className="row">
          <a className="btn primary" href="/api/problem-report" download>
            <Download />
            Download report
          </a>
          <a className="btn" href={NEW_ISSUE} target="_blank" rel="noreferrer">
            <ExternalLink />
            Report on GitHub
          </a>
        </div>
      </section>
    </>
  );
}
