import { useState } from "react";
import { UserPlus } from "lucide-react";
import type { Account, Role } from "@uptimehmi/model/protocol.ts";
import { RoleSelect } from "./RoleSelect.tsx";

const blank = { name: "", role: "operator" as Role, password: "", projects: "" };

type Props = {
  disabled: boolean;
  /** Answers whether the server accepted the user. */
  onAdd: (account: Account, password: string) => Promise<boolean>;
};

/** The form for a new user. */
export function AddUser({ disabled, onAdd }: Props) {
  const [draft, setDraft] = useState(blank);
  return (
    <form
      className="users-form"
      onSubmit={async (e) => {
        e.preventDefault();
        const projects = draft.projects
          .split(",")
          .map((p) => p.trim())
          .filter(Boolean);
        const account = {
          name: draft.name.trim(),
          role: draft.role,
          projects: projects.length ? projects : null,
        };
        if (await onAdd(account, draft.password)) setDraft(blank);
      }}
    >
      <h2 className="row">
        <UserPlus />
        Add user
      </h2>
      <label>
        Username
        <input
          required
          maxLength={40}
          pattern="[\w.\-]{1,40}"
          autoComplete="off"
          value={draft.name}
          onChange={(e) => setDraft({ ...draft, name: e.target.value })}
        />
      </label>
      <label>
        Role
        <RoleSelect value={draft.role} onChange={(role) => setDraft({ ...draft, role })} />
      </label>
      <label>
        Password
        <input
          type="password"
          required
          minLength={14}
          autoComplete="new-password"
          value={draft.password}
          onChange={(e) => setDraft({ ...draft, password: e.target.value })}
        />
        <small>At least 14 characters</small>
      </label>
      <label>
        Projects
        <input
          placeholder="All projects"
          value={draft.projects}
          onChange={(e) => setDraft({ ...draft, projects: e.target.value })}
        />
        <small>Optional, comma-separated IDs</small>
      </label>
      <button className="btn primary" disabled={disabled}>
        <UserPlus />
        Add user
      </button>
    </form>
  );
}
