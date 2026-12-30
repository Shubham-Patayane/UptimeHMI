import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, test, vi } from "vitest";
import type { Role, User } from "@uptimehmi/model/protocol.ts";
import { mockApi, Refused } from "../../../testing/api.ts";
import { Login } from "../src/shell/Login.tsx";
import { Rail } from "../src/shell/Rail.tsx";

describe("sign in", () => {
  const show = () => {
    const onUser = vi.fn();
    const onError = vi.fn();
    render(<Login dashboard error="" brand={null} onUser={onUser} onError={onError} />);
    return { onUser, onError };
  };
  const submit = async () => {
    await userEvent.type(screen.getByPlaceholderText("Username"), "sam");
    await userEvent.type(screen.getByPlaceholderText("Password"), "long-password-1");
    await userEvent.click(screen.getByRole("button", { name: "Sign in" }));
  };

  test("sends the name and password", async () => {
    const calls = mockApi({ login: { name: "sam", role: "operator" } });
    const { onUser } = show();
    await submit();
    expect(calls[0].body).toEqual({ name: "sam", password: "long-password-1" });
    expect(onUser).toHaveBeenCalledWith({ name: "sam", role: "operator" });
  });

  test("reports a wrong password", async () => {
    mockApi({
      login: () => {
        throw new Refused(401, "no");
      },
    });
    const { onUser, onError } = show();
    await submit();
    expect(onError).toHaveBeenCalledWith(expect.stringMatching(/username and password/));
    expect(onUser).not.toHaveBeenCalled();
  });
});

describe("side menu", () => {
  const show = (role: Role, patch: Partial<User> = {}, alarmCount = 0) => {
    const onSignOut = vi.fn();
    render(
      <Rail
        brand={null}
        user={{ name: "sam", role, local: false, ...patch }}
        lang="en"
        active="alarms"
        alarmCount={alarmCount}
        onSignOut={onSignOut}
      />,
    );
    return onSignOut;
  };
  const items = () => screen.getAllByRole("button").map((b) => b.textContent);

  test("engineers see every page", () => {
    show("engineer");
    expect(items()).toEqual(
      expect.arrayContaining(["Screen designer", "PLC connection", "Data logging"]),
    );
  });

  test("operators do not see the engineering tools", () => {
    show("operator");
    expect(items()).not.toContain("Screen designer");
    expect(items()).not.toContain("PLC connection");
    expect(items()).toContain("Data logging");
  });

  test("viewers do not see data logging either", () => {
    show("viewer");
    expect(items()).not.toContain("Data logging");
  });

  test("shows the number of active alarms and the version", () => {
    show("operator", {}, 3);
    expect(items()).toContain("Alarms (3)");
    expect(screen.getByText("v9.9.9")).toBeTruthy();
  });

  test("opens a page and signs out", async () => {
    const onSignOut = show("operator");
    await userEvent.click(screen.getByRole("button", { name: "Reports" }));
    expect(location.hash).toBe("#reports");
    await userEvent.click(screen.getByRole("button", { name: /Sign out/ }));
    expect(onSignOut).toHaveBeenCalledOnce();
  });

  test("a local engineer has nobody to sign out", () => {
    show("engineer", { local: true });
    expect(screen.queryByRole("button", { name: /Sign out/ })).toBeNull();
  });
});
