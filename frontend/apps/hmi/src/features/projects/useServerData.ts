import { useCallback, useState } from "react";
import { SignedOut } from "@uptimehmi/station-client/connection.ts";

/** What the server last answered, and why the last request failed. `run` waits for a request. */
export function useServerData<T>(expire: () => void) {
  const [data, setData] = useState<T>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const run = useCallback(
    async (work: Promise<T>) => {
      setBusy(true);
      try {
        setData(await work);
        setError("");
      } catch (e) {
        if (e instanceof SignedOut) expire();
        else setError((e as Error).message);
      } finally {
        setBusy(false);
      }
    },
    [expire],
  );
  return { data, error, busy, run };
}
