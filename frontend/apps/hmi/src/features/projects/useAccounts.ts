import { useEffect, useState } from "react";
import type { Account } from "@uptimehmi/model/protocol.ts";
import { api, SignedOut } from "@uptimehmi/station-client/connection.ts";

/** The users of this server and the changes to them. */
export function useAccounts(expire: () => void) {
  const [accounts, setAccounts] = useState<Account[]>();
  const [pending, setPending] = useState(false);
  const [status, setStatus] = useState<{ ok: boolean; text: string }>();

  useEffect(() => {
    api<Account[]>("accounts")
      .then(setAccounts)
      .catch((e) => {
        if (e instanceof SignedOut) expire();
        else setStatus({ ok: false, text: (e as Error).message });
      });
  }, [expire]);

  /** Sends one change; answers whether the server accepted it. */
  async function run(work: Promise<Account[]>, success: string) {
    setPending(true);
    setStatus(undefined);
    try {
      setAccounts(await work);
      setStatus({ ok: true, text: success });
      return true;
    } catch (e) {
      if (e instanceof SignedOut) expire();
      else setStatus({ ok: false, text: (e as Error).message });
      return false;
    } finally {
      setPending(false);
    }
  }

  const save = (account: Account, success: string, password?: string) =>
    run(api<Account[]>("accounts", { ...account, ...(password && { password }) }), success);
  const remove = (name: string) =>
    run(
      api<Account[]>(`accounts/${encodeURIComponent(name)}`, undefined, "DELETE"),
      `Removed ${name}`,
    );
  return { accounts, pending, status, save, remove };
}
