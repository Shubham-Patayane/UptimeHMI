import { MonitorCheck, ServerCrash, ServerCog } from "lucide-react";
import type { Standby } from "./useStandby.ts";

type Move = { label: string; go: () => void };

function banner({ here, goOn, goBack }: Standby) {
  if (goBack)
    return {
      Icon: ServerCog,
      text: "The server is back. This window still shows this PC.",
      move: { label: "Go back to the server", go: goBack },
    };
  if (here)
    return {
      Icon: MonitorCheck,
      text: "The server is off. This PC carries on. Settings can be changed once it is back.",
    };
  if (goOn)
    return {
      Icon: ServerCrash,
      text: "The server is off. This PC still runs the project. Changes that are not saved stay behind.",
      move: { label: "Continue on this PC", go: goOn },
    };
  return null;
}

/** Tells which machine this window shows, and offers the way to the other one. */
export function StandbyBanner({ standby }: { standby: Standby }) {
  const shown = banner(standby);
  if (!shown) return null;
  const { Icon, text, move }: { Icon: typeof ServerCog; text: string; move?: Move } = shown;
  return (
    <div className="banner row" role="status">
      <Icon />
      {text}
      {move && (
        <button className="link" onClick={move.go}>
          {move.label}
        </button>
      )}
    </div>
  );
}
