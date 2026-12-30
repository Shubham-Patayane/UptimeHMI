import { PanelLeftClose, PanelLeftOpen } from "lucide-react";

type Props = { open: boolean; onToggle: () => void };

/** Shows or hides the side menu, from the bar at the top. */
export function RailToggle({ open, onToggle }: Props) {
  const title = open ? "Collapse sidebar" : "Expand sidebar";
  return (
    <button type="button" className="btn" onClick={onToggle} aria-label={title} title={title}>
      {open ? <PanelLeftClose size={16} /> : <PanelLeftOpen size={16} />}
    </button>
  );
}
