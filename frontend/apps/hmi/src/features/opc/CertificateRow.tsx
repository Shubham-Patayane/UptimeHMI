import { day } from "@uptimehmi/model/time.ts";
import type { Certificate, Decide } from "./accessRequest.ts";

type Props = {
  item: Certificate;
  /** Offer to trust it, or to stop trusting it. */
  trust: boolean;
  canDecide: boolean;
  busy: boolean;
  decide: Decide;
};

/** The certificate of one PLC. */
export function CertificateRow({ item, trust, canDecide, busy, decide }: Props) {
  return (
    <div className="setting">
      <span>
        {item.name}
        <small>
          Valid until {day(item.until)}
          <br />
          <span className="mono plc-fingerprint">{item.fingerprint}</span>
        </small>
      </span>
      {canDecide && (
        <button
          type="button"
          className={trust ? "btn primary" : "btn"}
          disabled={busy}
          onClick={() => {
            if (
              trust &&
              !confirm(
                "Does this fingerprint match the one shown on the PLC or in its programming software?",
              )
            )
              return;
            void decide({
              action: trust ? "trust" : "distrust",
              fingerprint: item.fingerprint,
            });
          }}
        >
          {trust ? "Trust this PLC" : "Stop trusting"}
        </button>
      )}
    </div>
  );
}
