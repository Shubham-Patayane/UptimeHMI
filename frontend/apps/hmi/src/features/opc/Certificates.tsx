import { useState } from "react";
import { Download, FileUp, RefreshCw, ShieldPlus } from "lucide-react";
import { day } from "@uptimehmi/model/time.ts";
import { FormButtons } from "../../components/FormButtons.tsx";
import type { Certificate, Decide } from "./accessRequest.ts";

const certificateFiles = ".der,.cer,.crt,.pem";

/** The file as base64, or "" when none was chosen. */
const fileContent = (file?: File) =>
  new Promise<string>((resolve, reject) => {
    if (!file) return resolve("");
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1] ?? "");
    reader.onerror = () => reject(new Error("Cannot read this file"));
    reader.readAsDataURL(file);
  });

type UploadProps = { busy: boolean; decide: Decide };

/** For a PLC whose certificate was exported from its programming software. */
export function PlcCertificateUpload({ url, busy, decide }: UploadProps & { url: string }) {
  const [file, setFile] = useState<File>();
  const [open, setOpen] = useState(false);
  if (!open)
    return (
      <div className="row">
        <button type="button" className="btn" onClick={() => setOpen(true)}>
          <FileUp />
          Import certificate…
        </button>
      </div>
    );
  return (
    <form
      className="plc-form"
      aria-label="Import the certificate of this PLC"
      onSubmit={async (e) => {
        e.preventDefault();
        if (await decide({ action: "add-trusted", url, certificate: await fileContent(file) })) {
          setOpen(false);
          setFile(undefined);
        }
      }}
    >
      <label>
        PLC certificate file
        <input
          type="file"
          accept={certificateFiles}
          onChange={(e) => setFile(e.target.files?.[0])}
        />
      </label>
      <small>This server then trusts that PLC. Use only a file you got from the PLC itself.</small>
      <FormButtons
        submit="Import and trust"
        icon={ShieldPlus}
        disabled={busy || !file}
        onCancel={() => setOpen(false)}
      />
    </form>
  );
}

type OwnProps = UploadProps & { project: string; own: Certificate | null; canDecide: boolean };

/** What this server shows the PLC: made here, or handed over by the plant's own authority. */
export function OwnCertificate({ project, own, canDecide, busy, decide }: OwnProps) {
  const [open, setOpen] = useState(false);
  return (
    <>
      {own ? (
        <div className="setting">
          <span>
            {own.name}
            <small>
              Valid until {day(own.until)}
              <br />
              <span className="mono plc-fingerprint">{own.fingerprint}</span>
            </small>
            <small>Load it into the PLC's list of trusted clients.</small>
          </span>
          <a className="btn" href={`/api/plc-access/${project}/certificate`} download>
            <Download />
            Download this server's certificate
          </a>
        </div>
      ) : (
        <p>
          <small>
            None yet. It is created at the first connection to a real PLC, or now if you want to
            load it into the PLC first.
          </small>
        </p>
      )}
      {canDecide && !open && (
        <div className="row">
          <button
            type="button"
            className="btn"
            disabled={busy}
            onClick={() => {
              if (
                own &&
                !confirm(
                  "Create a new certificate? The old one is replaced. Every PLC of this project must trust the new one before it connects again.",
                )
              )
                return;
              void decide({ action: "create-certificate" });
            }}
          >
            {own ? <RefreshCw /> : <ShieldPlus />}
            {own ? "Create a new certificate" : "Create certificate"}
          </button>
          <button type="button" className="btn" onClick={() => setOpen(true)}>
            <FileUp />
            Install my own certificate…
          </button>
        </div>
      )}
      {canDecide && open && (
        <OwnUpload replaces={!!own} busy={busy} decide={decide} close={() => setOpen(false)} />
      )}
    </>
  );
}

type OwnUploadProps = UploadProps & { replaces: boolean; close: () => void };

function OwnUpload({ replaces, busy, decide, close }: OwnUploadProps) {
  const [certificate, setCertificate] = useState<File>();
  const [key, setKey] = useState<File>();
  const [password, setPassword] = useState("");
  return (
    <form
      className="plc-form"
      aria-label="Install my own certificate"
      onSubmit={async (e) => {
        e.preventDefault();
        if (
          replaces &&
          !confirm(
            "Replace this server's certificate? Every PLC of this project must trust the new one before it connects again.",
          )
        )
          return;
        const body = {
          action: "install-certificate",
          certificate: await fileContent(certificate),
          key: await fileContent(key),
          password,
        };
        if (await decide(body)) close();
      }}
    >
      <div className="ua-pair">
        <label>
          Certificate file
          <input
            type="file"
            accept={certificateFiles}
            onChange={(e) => setCertificate(e.target.files?.[0])}
          />
        </label>
        <label>
          Private key file
          <input
            type="file"
            accept=".pem,.key,.der"
            onChange={(e) => setKey(e.target.files?.[0])}
          />
        </label>
        <label>
          Password of the key file
          <input
            type="password"
            value={password}
            placeholder="Empty if it has none"
            autoComplete="new-password"
            onChange={(e) => setPassword(e.target.value)}
          />
        </label>
      </div>
      <small>
        For a certificate issued by your company or plant. It needs an RSA key of at least 2048 bits
        and an application URI.
      </small>
      <FormButtons
        submit="Install certificate"
        icon={ShieldPlus}
        disabled={busy || !certificate || !key}
        onCancel={close}
      />
    </form>
  );
}
