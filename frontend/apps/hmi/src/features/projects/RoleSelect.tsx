import type { Role } from "@uptimehmi/model/protocol.ts";
import { roleOrder, roles } from "./roles.ts";

type Props = {
  /** Names the list where no label stands beside it. */
  label?: string;
  value: Role;
  disabled?: boolean;
  onChange: (role: Role) => void;
};

export function RoleSelect({ label, value, disabled, onChange }: Props) {
  return (
    <select
      aria-label={label}
      value={value}
      disabled={disabled}
      onChange={(e) => onChange(e.target.value as Role)}
    >
      {roleOrder.map((role) => (
        <option key={role} value={role}>
          {roles[role].label}
        </option>
      ))}
    </select>
  );
}
