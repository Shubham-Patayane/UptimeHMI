import type { User } from "@uptimehmi/model/protocol.ts";
import { useOwnPages } from "./useOwnPages.ts";
import { useServerBack } from "./useServerBack.ts";

/** How this window gets along while the server is off. */
export type Standby = {
  /** The window shows this PC's own pages. */
  here: boolean;
  /** Moves to this PC's own pages, while the server is off and they are ready. */
  goOn?: () => void;
  /** Moves back to the server, once it answers again. */
  goBack?: () => void;
};

type Options = Parameters<typeof useOwnPages>[0] & { user: User | null | undefined };

export function useStandby(options: Options): Standby {
  const goOn = useOwnPages(options);
  const goBack = useServerBack(options.project, options.user);
  return { here: !!options.user?.thisPc, goOn, goBack };
}
