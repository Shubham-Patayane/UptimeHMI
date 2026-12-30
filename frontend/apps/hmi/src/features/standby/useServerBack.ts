import { useEffect, useState } from "react";
import type { User } from "@uptimehmi/model/protocol.ts";
import { askServer } from "@uptimehmi/station-client/request.ts";
import { moveTo } from "./address.ts";

type Server = { server: string; online: boolean };

/** On this PC's own pages: whether the server is back, and the way there. */
export function useServerBack(project: string | undefined, user: User | null | undefined) {
  const [server, setServer] = useState<Server>();
  const here = !!user?.thisPc;
  useEffect(() => {
    if (!here) return;
    const check = () =>
      void askServer<Server>("/api/this-pc")
        .then(setServer)
        .catch(() => setServer(undefined));
    check();
    const timer = window.setInterval(check, 3000);
    return () => clearInterval(timer);
  }, [here]);
  return here && project && server?.online ? () => moveTo(server.server, project) : undefined;
}
