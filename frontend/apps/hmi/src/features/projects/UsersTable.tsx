import { KeyRound, Trash2 } from "lucide-react";
import type { Account, Role } from "@uptimehmi/model/protocol.ts";
import { roles } from "./roles.ts";
import { RoleSelect } from "./RoleSelect.tsx";

type Props = {
  accounts: Account[];
  /** The name of whoever is signed in. Nobody may change their own role or remove themselves. */
  self: string;
  disabled: boolean;
  onRole: (account: Account, role: Role) => void;
  onPassword: (name: string) => void;
  onRemove: (name: string) => void;
};

/** One row per user, with the buttons in columns of their own. */
export function UsersTable({ accounts, self, disabled, onRole, onPassword, onRemove }: Props) {
  return (
    <div className="users-scroll" role="region" aria-label="Users" tabIndex={0}>
      <table className="users-table">
        <thead>
          <tr>
            <th>Username</th>
            <th>Role</th>
            <th>Project access</th>
            <th>Change role</th>
            <th>Password</th>
            <th>Remove</th>
          </tr>
        </thead>
        <tbody>
          {accounts.map((account) => {
            const { name, role, projects } = account;
            const own = name === self;
            return (
              <tr key={name}>
                <td className="mono">
                  {name}
                  {own && <small> (you)</small>}
                </td>
                <td>
                  <span className={`role-badge ${role}`}>{roles[role].label}</span>
                </td>
                <td className={projects ? "mono" : undefined}>
                  {projects?.join(", ") ?? "All projects"}
                </td>
                <td className="fit">
                  <RoleSelect
                    label={`Role for ${name}`}
                    value={role}
                    disabled={disabled || own}
                    onChange={(next) => onRole(account, next)}
                  />
                </td>
                <td className="fit">
                  <button
                    className="btn"
                    disabled={disabled}
                    aria-label={`Set password for ${name}`}
                    onClick={() => onPassword(name)}
                  >
                    <KeyRound />
                    Set password
                  </button>
                </td>
                <td className="fit">
                  <button
                    className="btn remove"
                    disabled={disabled || own}
                    aria-label={`Remove ${name}`}
                    title={own ? "You cannot remove yourself" : `Remove ${name}`}
                    onClick={() => onRemove(name)}
                  >
                    <Trash2 />
                    Remove
                  </button>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
