import { MonitorPlay } from "lucide-react";

/** Shown while the server has no projects. */
export function FirstProject() {
  return (
    <div className="card empty">
      <MonitorPlay />
      <h2>Create your first project</h2>
      <p>
        Start with the simulated skid. Design your screens, then add your PLC in PLC connection.
        They stay read-only unless an engineer allows HMI writes.
      </p>
    </div>
  );
}
