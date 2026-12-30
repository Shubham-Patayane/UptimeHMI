import { Trash2 } from "lucide-react";
import { CertificateRow } from "./CertificateRow.tsx";
import { OwnCertificate } from "./Certificates.tsx";
import type { PlcAccessState } from "./usePlcAccess.ts";

type Props = {
  project: string;
  /** The PLCs of the project. They show their own address and certificate. */
  plcs: string[];
  canDecide: boolean;
  security: PlcAccessState;
};

/** What this server shows every PLC, and what was allowed for PLCs the project does not read now. */
export function PlcAccess({ project, plcs, canDecide, security }: Props) {
  const { access, busy, decide } = security;
  if (!access) return null;
  const { addresses, waiting, trusted, own } = access;
  const spare = addresses.filter((item) => item.removable && !plcs.includes(item.url));
  const shown = addresses
    .filter((item) => plcs.includes(item.url))
    .map((item) => item.certificate?.fingerprint);
  const others = [
    ...waiting.map((item) => ({ item, trust: true })),
    ...trusted.map((item) => ({ item, trust: false })),
  ].filter(({ item }) => !shown.includes(item.fingerprint));
  return (
    <details className="plc-access">
      <summary>
        This server&apos;s certificate <small>Every real PLC must accept it once</small>
      </summary>
      <div>
        <OwnCertificate
          project={project}
          own={own}
          canDecide={canDecide}
          busy={busy}
          decide={decide}
        />
      </div>
      {spare.length > 0 && (
        <div>
          <h5>Allowed addresses this project does not use</h5>
          {spare.map(({ url }) => (
            <div key={url} className="setting">
              <span className="mono">{url}</span>
              {canDecide && (
                <button
                  type="button"
                  className="btn danger"
                  aria-label={`Remove ${url}`}
                  disabled={busy}
                  onClick={() => void decide({ action: "withdraw", url })}
                >
                  <Trash2 />
                </button>
              )}
            </div>
          ))}
        </div>
      )}
      {others.length > 0 && (
        <div>
          <h5>Other PLC certificates</h5>
          {others.map(({ item, trust }) => (
            <CertificateRow
              key={item.fingerprint}
              item={item}
              trust={trust}
              canDecide={canDecide}
              busy={busy}
              decide={decide}
            />
          ))}
        </div>
      )}
    </details>
  );
}
