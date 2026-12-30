import { useEffect, useState } from "react";
import type { User } from "@uptimehmi/model/protocol.ts";
import { pageAt, type ServerPage } from "./serverPages.ts";

/** The page of the server that is open. It follows the address, so Back and links work. */
export function useServerPage(user: User) {
  const [hash, setHash] = useState(location.hash);
  useEffect(() => {
    const change = () => setHash(location.hash);
    window.addEventListener("hashchange", change);
    return () => window.removeEventListener("hashchange", change);
  }, []);
  const go = (page: ServerPage) => {
    location.hash = page;
  };
  return { page: pageAt(hash, user), go };
}
