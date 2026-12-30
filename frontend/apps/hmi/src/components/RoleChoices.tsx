import { writeRoleChoices } from "@uptimehmi/model/opc.ts";

type WriteRole = (typeof writeRoleChoices)[number];

/** Which roles may write: every one ticked, and an empty list, stand for no limit. */
export function RoleChoices({
  roles,
  className,
  onChange,
}: {
  roles: readonly WriteRole[];
  className: string;
  onChange: (roles: WriteRole[]) => void;
}) {
  const ticked = (role: WriteRole) => !roles.length || roles.includes(role);
  return writeRoleChoices.map((role) => (
    <label className={className} key={role}>
      <input
        type="checkbox"
        checked={ticked(role)}
        onChange={(e) => {
          const next = writeRoleChoices.filter((r) => (r === role ? e.target.checked : ticked(r)));
          onChange(next.length === writeRoleChoices.length ? [] : next);
        }}
      />
      {role}
    </label>
  ));
}
