import type { ComponentProps } from "react";
import { CardHead } from "../../components/CardHead.tsx";
import { Copy } from "lucide-react";
import { PeerTransfer } from "./PeerTransfer.tsx";

/** Takes the screens of one project to another, and says how that differs from a whole project. */
export function CopyScreens(props: ComponentProps<typeof PeerTransfer>) {
  return (
    <section className="card">
      <CardHead icon={Copy} title="Copy screens to another project" />
      <div className="file">
        <p>
          <b>Export bundle</b> saves the screens and the PLC connection of this project in a file.
          In the other project, <b>Import bundle</b> replaces its screens with the ones in the file.
          Its PLC connection, presets and alarms stay as they are. To take the sequence, presets and
          alarm rules too, use <b>Export JSON</b> at the top of this page.
        </p>
        <PeerTransfer {...props} />
      </div>
    </section>
  );
}
