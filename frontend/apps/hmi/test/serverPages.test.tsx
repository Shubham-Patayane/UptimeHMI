import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, test, vi } from "vitest";
import type { User } from "@uptimehmi/model/protocol.ts";
import { mockApi } from "../../../testing/api.ts";
import { pageAt, pagesFor } from "../src/shell/server/serverPages.ts";
import { ServerShell } from "../src/shell/server/ServerShell.tsx";

const admin: User = { name: "ada", role: "admin", local: false };
const engineer: User = { name: "sam", role: "engineer", local: false };
const local: User = { name: "Local engineer", role: "engineer", local: true };

describe("the pages of the server", () => {
  test("come in the same order for everybody, without those a person may not open", () => {
    expect(pagesFor(admin)).toEqual([
      "map",
      "control-room",
      "users",
      "sign-ins",
      "usage-ping",
      "problem-report",
    ]);
    expect(pagesFor(engineer)).toEqual(["map", "control-room"]);
    expect(pagesFor(local)).toEqual([
      "map",
      "control-room",
      "users",
      "usage-ping",
      "problem-report",
    ]);
  });

  test("the system map opens first, and in place of a page that is not allowed", () => {
    expect(pageAt("", admin)).toBe("map");
    expect(pageAt("#users", admin)).toBe("users");
    expect(pageAt("#users", engineer)).toBe("map");
    expect(pageAt("#sign-ins", local)).toBe("map");
    expect(pageAt("#toString", admin)).toBe("map");
  });
});

describe("the side menu of the server", () => {
  const plcs = [{ kind: "opc", name: "PLC", address: "a", state: "retrying", tags: 1 }];
  const line = { id: "line", name: "Line", state: "running", pages: 1, panels: 0, tags: 1, plcs };
  const show = (user: User) => {
    mockApi({ projects: [line], clients: [], accounts: [{ ...admin, projects: null }] });
    render(
      <ServerShell user={user} lang="en" expire={vi.fn()} actions={null} onSignOut={vi.fn()} />,
    );
    return within(screen.getByRole("navigation", { name: "Server" }));
  };
  beforeEach(() => {
    location.hash = "";
  });

  test("opens its pages and names them in the window title", async () => {
    const menu = show(admin);
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("System map");
    // One PLC does not answer.
    await waitFor(() => expect(menu.getByText("(1)")).toBeTruthy());
    await userEvent.click(menu.getByRole("button", { name: "Users & roles" }));
    expect(await screen.findByRole("heading", { name: "Users & roles" })).toBeTruthy();
    expect(document.title).toBe("Users & roles · UptimeHMI");
    expect(location.hash).toBe("#users");
  });

  test("leaves out what an engineer may not open", () => {
    const menu = show(engineer);
    expect(menu.getAllByRole("button")).toHaveLength(2);
    expect(menu.queryByText("ADMINISTRATION")).toBeNull();
  });
});
