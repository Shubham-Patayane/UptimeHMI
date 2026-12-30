import { useState } from "react";

type Props = {
  login: string | null;
  busy: boolean;
  close: () => void;
  decide: (body: Record<string, string>) => Promise<boolean>;
};

/** The user name and password a PLC asks for. The password is never sent back to a panel. */
export function PlcLogin({ login, busy, close, decide }: Props) {
  const [name, setName] = useState(login ?? "");
  const [password, setPassword] = useState("");
  return (
    <form
      className="plc-form"
      aria-label="PLC sign-in"
      onSubmit={async (e) => {
        e.preventDefault();
        if (await decide({ action: "login", name, password })) close();
      }}
    >
      <div className="ua-pair">
        <label>
          PLC user name
          <input
            value={name}
            required
            maxLength={128}
            autoComplete="off"
            onChange={(e) => setName(e.target.value)}
          />
        </label>
        <label>
          PLC password
          <input
            type="password"
            value={password}
            maxLength={128}
            autoComplete="new-password"
            onChange={(e) => setPassword(e.target.value)}
          />
        </label>
      </div>
      <small>
        The user is set up in the PLC, not here. Many PLCs lock a user after several wrong
        passwords, so a refused one is tried again only after 10 minutes or when you save it here.
      </small>
      <div className="row">
        <button className="btn primary" disabled={busy}>
          Save PLC sign-in
        </button>
        {login !== null && (
          <button
            type="button"
            className="btn danger"
            disabled={busy}
            onClick={async () => {
              if (await decide({ action: "logout" })) close();
            }}
          >
            Remove PLC sign-in
          </button>
        )}
        <button type="button" className="btn" onClick={close}>
          Cancel
        </button>
      </div>
    </form>
  );
}
