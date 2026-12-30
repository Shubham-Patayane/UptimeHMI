import { useState } from "react";
import type { User } from "@uptimehmi/model/protocol.ts";
import { Empty } from "../../components/Empty.tsx";
import { PageTitle, type PageName } from "../../components/PageTitle.tsx";
import { AddUser } from "./AddUser.tsx";
import { FirstUser } from "./FirstUser.tsx";
import { NewPassword } from "./NewPassword.tsx";
import { roleOrder, roles } from "./roles.ts";
import { useAccounts } from "./useAccounts.ts";
import { UsersTable } from "./UsersTable.tsx";

type Props = PageName & { user: User; expire: () => void };

/** The users of this server: their roles, their passwords, adding and removing them. */
export function UsersPanel({ title, text, user, expire }: Props) {
  const { accounts, pending, status, save, remove } = useAccounts(expire);
  const [resetting, setResetting] = useState("");
  const changing = accounts?.find((account) => account.name === resetting);

  if (accounts && !accounts.length)
    return (
      <>
        <PageTitle title={title} text={text} />
        <FirstUser done={expire} />
      </>
    );
  return (
    <>
      <PageTitle title={title} text={text} />
      <section className="card users-panel" aria-label={title}>
        <div className="row users-head">
          <ul className="row users-legend" aria-label="Role permissions">
            {roleOrder.map((role) => (
              <li key={role}>
                <span className={`role-badge ${role}`}>{roles[role].label}</span>
                {roles[role].grants}
              </li>
            ))}
          </ul>
          <p>Changes apply immediately. Changed users sign in again.</p>
        </div>
        {!accounts ? (
          <Empty error={!!status}>{status?.text ?? "Loading users…"}</Empty>
        ) : (
          <>
            <UsersTable
              accounts={accounts}
              self={user.name}
              disabled={pending}
              onRole={(account, role) =>
                void save({ ...account, role }, `${account.name} is now ${roles[role].label}`)
              }
              onPassword={(name) => setResetting(resetting === name ? "" : name)}
              onRemove={(name) => {
                if (confirm(`Remove ${name}? They are signed out immediately.`)) void remove(name);
              }}
            />
            {changing && (
              <NewPassword
                key={resetting}
                name={resetting}
                disabled={pending}
                onSave={async (password) => {
                  if (await save(changing, `New password for ${resetting}`, password))
                    setResetting("");
                }}
                onCancel={() => setResetting("")}
              />
            )}
            <AddUser
              disabled={pending}
              onAdd={(account, password) => save(account, `Saved ${account.name}`, password)}
            />
            {status && (
              <div
                role={status.ok ? "status" : "alert"}
                className={status.ok ? "users-ok" : "danger"}
              >
                {status.text}
              </div>
            )}
          </>
        )}
      </section>
    </>
  );
}
