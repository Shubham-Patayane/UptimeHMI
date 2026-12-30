import type { Role } from "@uptimehmi/model/protocol.ts";

/** The roles from most to least rights, and what each may do. */
export const roles: Record<Role, { label: string; grants: string }> = {
  admin: { label: "Admin", grants: "full + users" },
  engineer: { label: "Engineer", grants: "design & config" },
  operator: { label: "Operator", grants: "operate & ack" },
  viewer: { label: "Viewer", grants: "read-only" },
};
export const roleOrder = Object.keys(roles) as Role[];
