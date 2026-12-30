import type { ReactNode } from "react";

/** Says why a list or panel shows nothing: it is empty, still loading, or (`error`) it failed. */
export function Empty({ error = false, children }: { error?: boolean; children: ReactNode }) {
  return error ? (
    <p className="empty danger" role="alert">
      {children}
    </p>
  ) : (
    <p className="empty">{children}</p>
  );
}
