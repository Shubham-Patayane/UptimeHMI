import { CertificateRow } from "./CertificateRow.tsx";
import { PlcCertificateUpload } from "./Certificates.tsx";
import type { Decide, PlcCertificateInfo } from "./accessRequest.ts";

type Props = {
  url: string;
  certificate: PlcCertificateInfo | null;
  canDecide: boolean;
  busy: boolean;
  decide: Decide;
};

function note({ trusted, shown, differs }: PlcCertificateInfo) {
  if (differs) return "The PLC shows this certificate, not the one from the imported file.";
  if (!trusted) return "Nobody has checked this certificate yet.";
  return shown
    ? "This server trusts this PLC."
    : "Imported from a file. The PLC has not shown it yet.";
}

/** The certificate of one PLC: trust the one it shows, or import it from a file. */
export function PlcCertificate({ url, certificate, canDecide, busy, decide }: Props) {
  return (
    <div>
      <h5>Certificate of this PLC</h5>
      {certificate ? (
        <>
          <small className={certificate.trusted && !certificate.differs ? "" : "danger"}>
            {note(certificate)}
          </small>
          <CertificateRow
            item={certificate}
            trust={!certificate.trusted}
            canDecide={canDecide}
            busy={busy}
            decide={decide}
          />
        </>
      ) : (
        <small>
          None yet. Select Test connection to read it from the PLC, or import it from a file.
        </small>
      )}
      {canDecide && <PlcCertificateUpload url={url} busy={busy} decide={decide} />}
    </div>
  );
}
