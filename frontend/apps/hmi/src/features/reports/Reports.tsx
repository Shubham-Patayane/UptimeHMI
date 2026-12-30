import { useCallback, useEffect, useState } from "react";
import { newId } from "@uptimehmi/model/newId.ts";
import {
  blankReport,
  parseReports,
  periodRange,
  rangeProblem,
  type ReportDef,
  type ReportPeriod,
} from "@uptimehmi/model/reports.ts";
import type { Tag } from "@uptimehmi/model/tags.ts";
import { api } from "@uptimehmi/station-client/connection.ts";
import { saveFile } from "../../download.ts";
import { ReportEditor } from "./ReportEditor.tsx";
import { ReportList } from "./ReportList.tsx";
import { ReportPreview, type Preview } from "./ReportPreview.tsx";
import { RunReport } from "./RunReport.tsx";
import { ScheduledReports } from "./ScheduledReports.tsx";
import { type Generated, type Listing, fetchText, localInput, fileStamp } from "./reportFiles.ts";
import "./reports.css";

type Props = {
  reports: ReportDef[];
  signals: Tag[];
  canEdit: boolean;
  save?: (reports: ReportDef[]) => Promise<unknown>;
};

/** The reports page: definitions, running one now, and the scheduled ones. */
export function Reports({ reports, signals, canEdit, save: publish }: Props) {
  const [listing, setListing] = useState<Listing>({ generated: [], next: {} });
  const [selected, setSelected] = useState(reports[0]?.id ?? "");
  const [period, setPeriod] = useState<ReportPeriod>(reports[0]?.period ?? "shift-8h");
  const [custom, setCustom] = useState(() => ({
    from: localInput(Date.now() - 8 * 3600_000),
    to: localInput(Date.now()),
  }));
  const [preview, setPreview] = useState<Preview>();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [draft, setDraft] = useState<ReportDef>();
  const numeric = signals.filter((s) => s.type === "number");
  const report = reports.find((r) => r.id === selected) ?? reports[0];

  const refresh = useCallback(
    () =>
      void api<Listing>("reports")
        .then(setListing)
        .catch(() => undefined),
    [],
  );
  useEffect(() => {
    refresh();
    const timer = window.setInterval(refresh, 30_000);
    return () => clearInterval(timer);
  }, [refresh]);

  function pick(id: string) {
    setSelected(id);
    const next = reports.find((r) => r.id === id);
    if (next) setPeriod(next.period);
  }

  const range = () =>
    periodRange(period, Date.now(), {
      from: new Date(custom.from).getTime(),
      to: new Date(custom.to).getTime(),
    });
  async function run(format: "html" | "csv") {
    if (!report) return;
    const { from, to } = range();
    const problem = rangeProblem({ from, to }, Date.now());
    if (problem) return setMessage(problem);
    setBusy(true);
    setMessage("");
    try {
      const text = await fetchText(
        `reports/run/${report.id}?from=${from}&to=${to}&format=${format}`,
      );
      if (format === "html") setPreview({ report, from, to, html: text });
      else saveFile(text, `${report.id}-${fileStamp(from)}.csv`, "text/csv;charset=utf-8");
    } catch (error) {
      setMessage((error as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function download(item: Generated, format: string) {
    try {
      const text = await fetchText(`reports/files/${item.file}.${format}`);
      if (format === "csv") saveFile(text, `${item.file}.csv`, "text/csv;charset=utf-8");
      else
        setPreview({
          report: reports.find((r) => r.id === item.report) ?? blankReport(item.report, []),
          from: item.from,
          to: item.to,
          html: text,
        });
    } catch (error) {
      setMessage((error as Error).message);
    }
  }

  async function store(next: ReportDef[]) {
    if (!publish) return;
    try {
      await publish(parseReports(next, signals));
      setDraft(undefined);
      refresh();
    } catch (error) {
      setMessage((error as Error).message);
    }
  }

  return (
    <div className="stack">
      <ReportList
        reports={reports}
        next={listing.next}
        selected={report?.id}
        author={canEdit}
        canEdit={canEdit && !!publish}
        editing={!!draft}
        onPick={pick}
        onNew={() =>
          setDraft(
            blankReport(
              newId(),
              numeric.slice(0, 4).map((s) => s.id),
            ),
          )
        }
        onEdit={setDraft}
        onDelete={(item) => void store(reports.filter((r) => r.id !== item.id))}
      />

      {draft && (
        <ReportEditor
          draft={draft}
          isNew={!reports.some((r) => r.id === draft.id)}
          signals={numeric}
          onChange={setDraft}
          onCancel={() => setDraft(undefined)}
          onSave={() =>
            void store(
              reports.some((r) => r.id === draft.id)
                ? reports.map((r) => (r.id === draft.id ? draft : r))
                : [...reports, draft],
            )
          }
        />
      )}

      {report && (
        <RunReport
          name={report.name}
          period={period}
          setPeriod={setPeriod}
          custom={custom}
          setCustom={setCustom}
          busy={busy}
          message={message}
          onRun={(format) => void run(format)}
        />
      )}

      {preview && <ReportPreview preview={preview} />}

      <ScheduledReports
        generated={listing.generated}
        onRefresh={refresh}
        onOpen={(item, format) => void download(item, format)}
      />
    </div>
  );
}
