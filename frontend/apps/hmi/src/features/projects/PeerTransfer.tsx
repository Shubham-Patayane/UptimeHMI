import { useState } from "react";
import { FileButton } from "../../components/FileButton.tsx";
import { Download } from "lucide-react";
import { saveLimit } from "@uptimehmi/model/project.ts";

type Layout = Record<string, unknown>;
type Bundle = {
  format: "uptimehmi-bundle";
  version: 1;
  project: { id: string; name: string };
  layout: Layout;
  opc: Record<string, unknown>;
};

const FORMAT = "uptimehmi-bundle";
const VERSION = 1;
const SAFE_ID = /^[a-z0-9][a-z0-9_-]{0,39}$/;
const DEVICE = /^(con|prn|aux|nul|com\d|lpt\d)$/;

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

// Says what is wrong with a file before anything of it is used.
function parseBundle(raw: unknown): Bundle {
  if (!isObject(raw)) throw new Error("A project bundle must be a JSON object.");
  if (raw.format !== FORMAT) throw new Error("This file is not an UptimeHMI project bundle.");
  if (raw.version !== VERSION)
    throw new Error(
      `Unsupported bundle version ${JSON.stringify(raw.version)}. Expected ${VERSION}.`,
    );
  const { project, layout } = raw;
  if (!isObject(project)) throw new Error("The bundle has no project section.");
  const { id, name } = project;
  if (typeof id !== "string" || !SAFE_ID.test(id) || DEVICE.test(id))
    throw new Error("The bundle project ID is invalid.");
  if (
    typeof name !== "string" ||
    !name.trim() ||
    name.length > 48 ||
    // eslint-disable-next-line no-control-regex
    /[\u0000-\u001f\u007f-\u009f]/.test(name)
  )
    throw new Error("The bundle project name must be 1–48 printable characters.");
  if (!isObject(layout)) throw new Error("The bundle layout must be an object.");
  const pages = layout.pages ?? [];
  if (!Array.isArray(pages) || !pages.every(isObject))
    throw new Error("The bundle layout pages must be a list of objects.");
  const opc = raw.opc ?? {};
  if (!isObject(opc)) throw new Error("The bundle OPC UA section must be an object.");
  return { format: FORMAT, version: VERSION, project: { id, name: name.trim() }, layout, opc };
}

export function PeerTransfer({
  projectId,
  projectName,
  layout,
  opc,
  onImport,
}: {
  projectId: string;
  projectName: string;
  layout: Layout;
  opc?: Record<string, unknown>;
  onImport: (bundle: Bundle) => void;
}) {
  const [status, setStatus] = useState<{ ok: boolean; text: string }>();

  function download() {
    const bundle: Bundle = {
      format: FORMAT,
      version: VERSION,
      project: { id: projectId, name: projectName },
      layout,
      opc: opc ?? {},
    };
    const url = URL.createObjectURL(
      new Blob([JSON.stringify(bundle, null, 2)], { type: "application/json" }),
    );
    const link = document.createElement("a");
    link.href = url;
    link.download = `${projectId}.uptime_hmi.json`;
    link.click();
    URL.revokeObjectURL(url);
    setStatus({ ok: true, text: `Exported ${link.download}` });
  }

  function load(file: File) {
    if (file.size > saveLimit)
      return setStatus({
        ok: false,
        text: `Bundle is larger than ${saveLimit / (1024 * 1024)} MB.`,
      });
    const reader = new FileReader();
    reader.onerror = () => setStatus({ ok: false, text: `Could not read ${file.name}.` });
    reader.onload = () => {
      try {
        const bundle = parseBundle(JSON.parse(String(reader.result)));
        onImport(bundle);
        setStatus({ ok: true, text: `Imported ${bundle.project.name} (${bundle.project.id}).` });
      } catch (e) {
        setStatus({
          ok: false,
          text: e instanceof SyntaxError ? "The file is not valid JSON." : (e as Error).message,
        });
      }
    };
    reader.readAsText(file);
  }

  return (
    <section className="stack" aria-label="Peer transfer">
      <div className="row">
        <button className="btn" type="button" onClick={download}>
          <Download />
          Export bundle
        </button>
        <FileButton label="Import bundle" accept=".json,application/json" onFile={load} />
      </div>
      {status && (
        <span role={status.ok ? "status" : "alert"} className={status.ok ? undefined : "danger"}>
          {status.text}
        </span>
      )}
    </section>
  );
}
