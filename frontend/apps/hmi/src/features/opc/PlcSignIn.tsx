import { useState } from "react";
import { LogIn } from "lucide-react";
import { PlcLogin } from "./PlcLogin.tsx";
import type { Decide } from "./accessRequest.ts";

type Props = {
  url: string;
  login: string | null;
  canDecide: boolean;
  busy: boolean;
  decide: Decide;
};

/** How the project signs in to one PLC. */
export function PlcSignIn({ url, login, canDecide, busy, decide }: Props) {
  const [open, setOpen] = useState(false);
  return (
    <div>
      <h5>Sign-in</h5>
      {open ? (
        <PlcLogin
          login={login}
          busy={busy}
          close={() => setOpen(false)}
          decide={(body) => decide({ ...body, url })}
        />
      ) : (
        <div className="row">
          <small>{login === null ? "Connects without a user name" : `Signs in as ${login}`}</small>
          {canDecide && (
            <button type="button" className="btn" onClick={() => setOpen(true)}>
              <LogIn />
              {login === null ? "Set PLC sign-in" : "Change PLC sign-in"}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
