import { useRef } from "react";
import { CardHead } from "../../components/CardHead.tsx";
import type { ReportDef } from "@uptimehmi/model/reports.ts";
import { stamp } from "@uptimehmi/model/time.ts";
import { Download, FileText, Printer } from "lucide-react";
import { saveFile } from "../../download.ts";
import { fileStamp } from "./reportFiles.ts";

export type Preview = { report: ReportDef; from: number; to: number; html: string };

/** A finished report, to read, print or save. */
export function ReportPreview({ preview }: { preview: Preview }) {
  const frame = useRef<HTMLIFrameElement>(null);
  return (
    <section className="card">
      <CardHead
        icon={FileText}
        title={
          <>
            {preview.report.name} · {stamp(preview.from)} – {stamp(preview.to)}
          </>
        }
      >
        <button className="btn" onClick={() => frame.current?.contentWindow?.print()}>
          <Printer />
          Print / Save as PDF
        </button>
        <button
          className="btn"
          onClick={() =>
            saveFile(
              preview.html,
              `${preview.report.id}-${fileStamp(preview.from)}.html`,
              "text/html;charset=utf-8",
            )
          }
        >
          <Download />
          HTML
        </button>
      </CardHead>
      {/* No scripts may run in the report; same-origin only lets this page print the frame. */}
      <iframe
        ref={frame}
        className="reports-preview"
        title="Report preview"
        sandbox="allow-same-origin allow-modals"
        srcDoc={preview.html}
      />
    </section>
  );
}
