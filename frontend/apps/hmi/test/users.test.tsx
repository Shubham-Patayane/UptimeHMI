import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, test, vi } from "vitest";
import type { Account, User } from "@uptimehmi/model/protocol.ts";
import { mockApi, Refused } from "../../../testing/api.ts";
import { SignInLog } from "../src/features/projects/SignInLog.tsx";
import { UsersPanel } from "../src/features/projects/UsersPanel.tsx";

const local: User = { name: "Local engineer", role: "engineer", local: true };
const ada: User = { name: "ada", role: "admin", local: false };
const list: Account[] = [
  { name: "ada", role: "admin", projects: null },
  { name: "olga", role: "operator", projects: ["line"] },
];
const password = "a-long-enough-password";
const show = (user: User, accounts: unknown) => {
  const calls = mockApi({ accounts });
  const expire = vi.fn();
  render(<UsersPanel title="Users & roles" text="" user={user} expire={expire} />);
  return { calls, expire };
};

describe("a server without users", () => {
  const create = async (again: string) => {
    await userEvent.type(await screen.findByLabelText("Username"), "ada");
    await userEvent.type(screen.getByLabelText(/^Password/), password);
    await userEvent.type(screen.getByLabelText("Repeat password"), again);
    await userEvent.click(screen.getByRole("button", { name: "Turn on sign-in" }));
  };

  test("creates the first admin and then asks to sign in", async () => {
    const { calls, expire } = show(local, []);
    await create(password);
    await waitFor(() => expect(expire).toHaveBeenCalledOnce());
    expect(calls.at(-1)?.body).toEqual({ name: "ada", role: "admin", password, projects: null });
  });

  test("notices a mistyped password before it locks anybody out", async () => {
    const { calls, expire } = show(local, []);
    await create("something-else-entirely");
    expect(screen.getByRole("alert").textContent).toMatch(/not the same/);
    expect(calls.filter((call) => call.method === "POST")).toHaveLength(0);
    expect(expire).not.toHaveBeenCalled();
  });

  test("says what the server refused", async () => {
    const { expire } = show(local, (body: unknown) => {
      if (body) throw new Refused(400, "Use 1–40 letters");
      return [];
    });
    await create(password);
    expect((await screen.findByRole("alert")).textContent).toBe("Use 1–40 letters");
    expect(expire).not.toHaveBeenCalled();
  });
});

test("an admin sets a new password without changing the role or the projects", async () => {
  const { calls } = show(ada, list);
  await userEvent.click(await screen.findByRole("button", { name: "Set password for olga" }));
  await userEvent.type(screen.getByLabelText(/New password for olga/), password);
  await userEvent.click(screen.getByRole("button", { name: "Save password" }));
  expect(await screen.findByText("New password for olga")).toBeTruthy();
  expect(calls.at(-1)?.body).toEqual({ ...list[1], password });
});

test("setting a password and removing a user are columns of the same row", async () => {
  const { calls } = show(ada, list);
  const row = (await screen.findByRole("button", { name: "Remove olga" })).closest("tr")!;
  const cell = (name: string) => within(row).getByRole("button", { name }).closest("td")!;
  const headings = screen.getAllByRole("columnheader").map((head) => head.textContent);
  expect(headings[cell("Set password for olga").cellIndex]).toBe("Password");
  expect(headings[cell("Remove olga").cellIndex]).toBe("Remove");
  expect(screen.getByRole("button", { name: "Remove ada" })).toHaveProperty("disabled", true);
  vi.spyOn(window, "confirm").mockReturnValueOnce(false);
  await userEvent.click(within(row).getByRole("button", { name: "Remove olga" }));
  expect(calls).toHaveLength(1);
});

describe("the sign-in log", () => {
  const entry = { at: "2026-12-27T10:00:00+01:00", address: "10.0.0.8" };
  const log = {
    files: [
      { name: "sign-ins-0002.jsonl", size: 900 },
      { name: "sign-ins-0001.jsonl", size: 5 * 1024 * 1024 },
    ],
    file: "sign-ins-0002.jsonl",
    entries: [
      { ...entry, event: "refused", user: null, role: null },
      { ...entry, event: "signed-in", user: "olga", role: "operator" },
    ],
  };

  test("shows who, when and from where, and opens older files", async () => {
    const older = { ...log, file: "sign-ins-0001.jsonl", entries: [] };
    mockApi({ "sign-ins": log, "sign-ins?file=sign-ins-0001.jsonl": older });
    render(<SignInLog title="Sign-in log" text="" expire={vi.fn()} />);
    expect((await screen.findByText("olga")).closest("tr")?.textContent).toMatch(
      /27\/12\/2026.*operatorSigned in10\.0\.0\.8/,
    );
    expect(screen.getByText("Unknown name")).toBeTruthy();
    await userEvent.selectOptions(screen.getByLabelText("Log file"), "sign-ins-0001.jsonl");
    const link = await screen.findByRole("link", { name: "Download" });
    await waitFor(() =>
      expect(link.getAttribute("href")).toBe("/api/sign-ins/sign-ins-0001.jsonl"),
    );
  });

  test("a file is deleted only after asking", async () => {
    const calls = mockApi({
      "sign-ins": log,
      "sign-ins/sign-ins-0002.jsonl": { ...log, files: [], file: "", entries: [] },
    });
    vi.spyOn(window, "confirm").mockReturnValueOnce(false).mockReturnValueOnce(true);
    render(<SignInLog title="Sign-in log" text="" expire={vi.fn()} />);
    const button = await screen.findByRole("button", { name: "Delete file" });
    await userEvent.click(button);
    expect(calls).toHaveLength(1);
    await userEvent.click(button);
    await waitFor(() => expect(calls.at(-1)?.method).toBe("DELETE"));
  });
});
