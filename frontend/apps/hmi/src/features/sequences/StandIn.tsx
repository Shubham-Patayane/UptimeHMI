import { useState } from "react";
import type { TakeoverAction, TakeoverStatus } from "@uptimehmi/model/takeover.ts";

type Props = {
  pc: string;
  status: TakeoverStatus;
  operator: boolean;
  decide: (action: TakeoverAction) => Promise<void>;
};

/** Shown while the server is in control instead of the client PC: what happened, and what to decide. */
export function StandIn({ pc, status, operator, decide }: Props) {
  const [busy, setBusy] = useState(false);
  const { offer, ready } = status;

  async function choose(action: TakeoverAction) {
    setBusy(true);
    try {
      await decide(action);
    } catch {
      // The shell reports rejected commands.
    } finally {
      setBusy(false);
    }
  }
  const choice = (action: TakeoverAction, label: string, primary = false) => (
    <button
      className={primary ? "btn primary" : "btn"}
      disabled={!operator || busy}
      onClick={() => void choose(action)}
    >
      {label}
    </button>
  );

  return (
    <div className="seq-stand-in" role="alert">
      <strong>The server is in control</strong>
      {offer && (
        <>
          <p>
            {pc} stopped while running “{offer.name}”, at step {offer.step}. Check the machine
            first. Continuing repeats step {offer.step} from its start.
          </p>
          {offer.note && <p>{offer.note}</p>}
          <div className="row">
            {offer.possible && choice("continue", `Continue from step ${offer.step}`, true)}
            {choice("dismiss", "Give up this run")}
          </div>
        </>
      )}
      {!offer && ready && (
        <>
          <p>{pc} is back online and ready. Until you decide, the server stays in control.</p>
          <div className="row">{choice("return", "Give control back", true)}</div>
        </>
      )}
      {!offer && !ready && (
        <p>
          Sequences and PLC writes work from every panel. {pc} can take over again once it is back
          and no sequence runs here.
        </p>
      )}
    </div>
  );
}
