import type { ReactNode } from "react";
import { MonitorPlay } from "lucide-react";
import type { User } from "@uptimehmi/model/protocol.ts";

type Props = { user: User; brand: ReactNode; actions: ReactNode };

/** The projects page of someone who may only open certain panels. */
export function AssignedPanels({ user, brand, actions }: Props) {
  return (
    <section className="card login stack">
      {brand}
      <h3>{user.name} · Assigned panels</h3>
      {user.projects?.map((id) => (
        <a className="link" key={id} href={`/projects/${id}/#screens`}>
          <MonitorPlay />
          {id}
        </a>
      )) ?? <span>Open the operator URL provided by your server engineer.</span>}
      {actions}
    </section>
  );
}
