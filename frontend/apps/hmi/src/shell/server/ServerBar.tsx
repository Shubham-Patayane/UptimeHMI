import type { ReactNode } from "react";
import { Server } from "lucide-react";
import { RailToggle } from "../RailToggle.tsx";

type Props = { railOpen: boolean; onToggleRail: () => void; actions: ReactNode };

/** The bar above the pages of the server: its address, and the account. */
export function ServerBar({ railOpen, onToggleRail, actions }: Props) {
  return (
    <header className="top">
      <div className="row">
        <RailToggle open={railOpen} onToggle={onToggleRail} />
        <Server />
        <b>{location.host}</b>
      </div>
      {actions}
    </header>
  );
}
