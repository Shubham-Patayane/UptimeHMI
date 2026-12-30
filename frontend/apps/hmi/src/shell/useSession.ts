import { useCallback, useEffect, useState } from "react";
import type { User } from "@uptimehmi/model/protocol.ts";
import { api, SignedOut } from "@uptimehmi/station-client/connection.ts";

/** Who is signed in: undefined until the server answered, null when nobody is. */
export function useSession() {
  const [user, setUser] = useState<User | null>();
  const [offline, setOffline] = useState(false);
  const expire = useCallback(() => setUser(null), []);
  useEffect(() => {
    let retry: number | undefined;
    let disposed = false;
    function connect() {
      void api<User>("me")
        .then(setUser)
        .catch((error) => {
          if (disposed) return;
          if (error instanceof SignedOut) return expire();
          setOffline(true);
          retry = window.setTimeout(connect, 2000);
        });
    }
    connect();
    return () => {
      disposed = true;
      clearTimeout(retry);
    };
  }, [expire]);
  return { user, setUser, expire, offline };
}
