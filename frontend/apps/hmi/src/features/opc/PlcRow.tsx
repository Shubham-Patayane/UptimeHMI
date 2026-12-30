import { Settings2 } from "lucide-react";
import { plcLabel, plcName, type Source, type UaStatus } from "@uptimehmi/model/opc.ts";
import { Row } from "../../components/RowTable.tsx";
import type { AllowedAddress } from "./accessRequest.ts";
import { ownStatus, plcState } from "./plcState.ts";
import { tagCount } from "./plcs.ts";

type Props = {
  source: Source;
  url: string;
  status?: UaStatus;
  /** Whether the project may connect to it. Undefined until the list was read. */
  allowed?: boolean;
  /** Its sign-in and certificate, on a projects server. */
  access?: AllowedAddress;
  open: boolean;
  toggle: () => void;
};

function certificateText({ secure, certificate }: AllowedAddress) {
  if (!secure) return "Not needed";
  if (!certificate) return "None yet";
  return certificate.trusted ? "Trusted" : <span className="danger">Not trusted</span>;
}

/** One PLC of the project at a glance. */
export function PlcRow({ source, url, status, allowed, access, open, toggle }: Props) {
  const own = ownStatus(status, url, source.endpoint);
  const label = plcLabel(source, url);
  const tags = tagCount(source, url);
  const refused = allowed === false;
  return (
    <Row>
      <span className="plc-title">
        {source.names?.[url] && <b>{label}</b>}
        <span className="mono">{plcName(url)}</span>
      </span>
      <span className="plc-state">
        <span className={refused ? "danger" : `ua-${own?.state ?? "off"}`}>
          {refused ? "Address not allowed" : plcState(own?.state)}
        </span>
        {own?.state === "retrying" && <small>{own.message}</small>}
      </span>
      <span className="plc-cell" data-label="Certificate">
        {access ? certificateText(access) : "–"}
      </span>
      <span className="plc-cell" data-label="Sign-in">
        {access ? (access.secure ? (access.login ?? "Anonymous") : "Not needed") : "–"}
      </span>
      <span className="plc-cell" data-label="Tags">
        {tags}
      </span>
      <span>
        <button
          type="button"
          className="btn"
          aria-label={`Settings of ${label}`}
          aria-expanded={open}
          onClick={toggle}
        >
          <Settings2 />
          Settings
        </button>
      </span>
    </Row>
  );
}
