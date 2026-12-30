import { useState } from "react";
import { LogIn, UserPlus } from "lucide-react";
import { api } from "@uptimehmi/station-client/connection.ts";
import { ErrorText } from "../../components/ErrorText.tsx";

/** Shown while the server has no users: whoever sits at the server PC is the local engineer. */
export function FirstUser({ done }: { done: () => void }) {
  const [password, setPassword] = useState("");
  const [again, setAgain] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  return (
    <section className="card users-panel" aria-labelledby="users-title">
      <div className="row users-head">
        <h2 id="users-title" className="row">
          <UserPlus />
          Create the first admin
        </h2>
        <span className="role-badge">Sign-in is off</span>
      </div>
      <p>
        Everybody who opens this page on this PC has full access as the local engineer. Create the
        first admin to turn on sign-in. You then sign in with that name, and can add engineers,
        operators and viewers here.
      </p>
      <form
        className="users-form"
        aria-label="Create the first admin"
        onSubmit={async (e) => {
          e.preventDefault();
          if (password !== again) return setError("The two passwords are not the same.");
          const name = String(new FormData(e.currentTarget).get("name")).trim();
          setPending(true);
          setError("");
          try {
            await api("accounts", { name, role: "admin", password, projects: null });
            done();
          } catch (caught) {
            setError((caught as Error).message);
            setPending(false);
          }
        }}
      >
        <label>
          Username
          <input
            name="name"
            required
            maxLength={40}
            pattern="[\w.\-]{1,40}"
            autoComplete="username"
          />
        </label>
        <label>
          Password
          <input
            type="password"
            required
            minLength={14}
            autoComplete="new-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
          <small>At least 14 characters</small>
        </label>
        <label>
          Repeat password
          <input
            type="password"
            required
            autoComplete="new-password"
            value={again}
            onChange={(e) => setAgain(e.target.value)}
          />
        </label>
        <button className="btn primary" disabled={pending}>
          <LogIn />
          Turn on sign-in
        </button>
      </form>
      <ErrorText as="div">{error}</ErrorText>
    </section>
  );
}
