import type { ReactNode } from "react";
import { api, managedId } from "@uptimehmi/station-client/connection.ts";
import type { User } from "@uptimehmi/model/protocol.ts";
import { About } from "./About.tsx";

export function Login({
  dashboard,
  error,
  brand,
  onUser,
  onError,
}: {
  dashboard: boolean;
  error: string;
  brand: ReactNode;
  onUser: (user: User) => void;
  onError: (message: string) => void;
}) {
  return (
    <form
      className="card login stack"
      onSubmit={async (event) => {
        event.preventDefault();
        try {
          onUser(await api<User>("login", Object.fromEntries(new FormData(event.currentTarget))));
        } catch (caught) {
          onError((caught as Error).message);
        }
      }}
    >
      {brand}
      <h3>Sign in to {dashboard ? "the control room" : (managedId ?? "the station")}</h3>
      <input name="name" placeholder="Username" required autoComplete="username" />
      <input
        name="password"
        placeholder="Password"
        type="password"
        required
        autoComplete="current-password"
      />
      <button className="btn primary">Sign in</button>
      {error && <span className="danger">{error}</span>}
      <About className="about-link" label="About UptimeHMI">
        © 2026 UptimeHMI · Open source · About
      </About>
    </form>
  );
}
