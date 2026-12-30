import { useState } from "react";
import { ShieldCheck, Trash2, Unplug } from "lucide-react";
import { plcLabel, sourceEndpoints, type Source } from "@uptimehmi/model/opc.ts";
import { PlcCertificate } from "./PlcCertificate.tsx";
import { PlcIdentity } from "./PlcIdentity.tsx";
import { PlcSignIn } from "./PlcSignIn.tsx";
import type { TestResult } from "./accessRequest.ts";
import { tagCount } from "./plcs.ts";
import type { PlcAccessState } from "./usePlcAccess.ts";

type Props = {
  source: Source;
  url: string;
  allowed?: boolean;
  /** Absent on a station without a projects server. */
  security?: PlcAccessState;
  free: string[];
  canDecide: boolean;
  busy: boolean;
  /** The project is connected, so its first PLC stays as it is. */
  active: boolean;
  save: (name: string, address: string) => void;
  remove: () => void;
};

/** Everything about one PLC: name, address, sign-in, certificate and a test. */
export function PlcSettings(props: Props) {
  const { source, url, allowed, security, free, canDecide, active, save, remove } = props;
  const [result, setResult] = useState<TestResult>();
  const [testing, setTesting] = useState(false);
  const busy = props.busy || !!security?.busy;
  const label = plcLabel(source, url);
  const fixed = active && url === source.endpoint;
  const tags = tagCount(source, url);
  const access = security?.access?.addresses.find((item) => item.url === url);
  const blocked =
    (sourceEndpoints(source).length === 1 &&
      "A project keeps at least one PLC. Change it instead.") ||
    (tags > 0 && "Remove its tags first") ||
    (fixed && "Disconnect first") ||
    undefined;
  return (
    <section className="plc-settings" aria-label={`Settings of ${label}`}>
      <PlcIdentity
        key={`${label}\n${url}`}
        name={source.names?.[url] ?? ""}
        url={url}
        free={free}
        canDecide={canDecide && !!security}
        busy={busy}
        fixed={fixed}
        save={save}
      />
      {security && allowed === false && (
        <div className="row">
          <span className="danger">This address is not allowed yet.</span>
          {canDecide ? (
            <button
              type="button"
              className="btn"
              disabled={busy}
              onClick={() => void security.decide({ action: "approve", url })}
            >
              <ShieldCheck />
              Allow address
            </button>
          ) : (
            <small>An administrator can allow it here.</small>
          )}
        </div>
      )}
      {security && access?.secure && (
        <>
          <PlcSignIn
            url={url}
            login={access.login}
            canDecide={canDecide}
            busy={busy}
            decide={security.decide}
          />
          <PlcCertificate
            url={url}
            certificate={access.certificate}
            canDecide={canDecide}
            busy={busy}
            decide={security.decide}
          />
        </>
      )}
      {access && !access.secure && (
        <small>The simulated PLC of this PC needs neither a sign-in nor a certificate.</small>
      )}
      <div className="row">
        {security && access && (
          <button
            type="button"
            className="btn"
            disabled={busy || testing}
            onClick={async () => {
              setTesting(true);
              setResult(undefined);
              setResult(await security.test(url));
              setTesting(false);
            }}
          >
            <Unplug />
            {testing ? "Testing…" : "Test connection"}
          </button>
        )}
        <button
          type="button"
          className="btn danger"
          aria-label={`Remove ${label} from this project`}
          disabled={busy || !!blocked}
          title={blocked}
          onClick={() => {
            if (confirm(`Remove ${label} from this project?`)) remove();
          }}
        >
          <Trash2 />
          Remove from project
        </button>
        {result && (
          <span role="status" className={result.ok ? "ua-online" : "danger"}>
            {result.message}
          </span>
        )}
      </div>
    </section>
  );
}
