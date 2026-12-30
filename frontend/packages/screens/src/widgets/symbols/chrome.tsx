import type { ReactNode } from "react";
import type { Variant } from "@uptimehmi/model/screens.ts";

// A compact or bare button whose tag is unusable still reads as one slim row.
export function SlimNotice({ label, variant }: { label: string; variant: Variant }) {
  return (
    <div className="sb-cw" data-variant={variant} data-kind="button">
      {variant === "compact" && (
        <span className="sb-cw-label" title={label}>
          {label}
        </span>
      )}
      <span className="sb-cw-note danger">Binding unavailable</span>
    </div>
  );
}

// Equipment state under a symbol: a small dot and word, so colour is never the only cue.
export function StatePill({ on, children }: { on: boolean; children: ReactNode }) {
  return (
    <span className="sb-state-pill" data-on={on}>
      <i aria-hidden="true" />
      {children}
    </span>
  );
}
