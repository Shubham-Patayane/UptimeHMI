import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, test, vi } from "vitest";
import { About } from "../src/shell/About.tsx";
import { Login } from "../src/shell/Login.tsx";

// Vitest cannot load files above the frontend folder. e2e/pages.spec.ts reads the real texts.
vi.mock("../../../../LICENSE?raw", () => ({ default: "license text" }));
vi.mock("../../../../NOTICE?raw", () => ({ default: "notice text" }));

beforeEach(() => {
  // The simulated browser may not know pop-up windows.
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
});

const open = async () => {
  render(
    <About className="btn" label="About UptimeHMI">
      i
    </About>,
  );
  await userEvent.click(screen.getByRole("button", { name: "About UptimeHMI" }));
};

test("shows the owner, the license, the missing warranty and the source", async () => {
  await open();
  expect(screen.getByText("© 2026 UptimeHMI, an open-source project")).toBeTruthy();
  expect(screen.getByAltText("UptimeHMI logo")).toBeTruthy();
  expect(screen.getByText(/Affero General Public License, version 3.*no warranty/)).toBeTruthy();
  expect(screen.getByRole("link", { name: /github/ }).getAttribute("href")).toBe(
    "https://github.com/UptimeHMI/UptimeHMI",
  );
  await userEvent.click(screen.getByRole("button", { name: "Close" }));
  expect(screen.queryByText("© 2026 UptimeHMI, an open-source project")).toBeNull();
});

test.each([
  ["License", "license text"],
  ["Notices and additional terms", "notice text"],
])("%s opens and closes the %s", async (name, text) => {
  await open();
  await userEvent.click(screen.getByRole("button", { name }));
  await waitFor(() => expect(screen.getByRole("region", { name }).textContent).toBe(text));
  await userEvent.click(screen.getByRole("button", { name }));
  expect(screen.queryByRole("region", { name })).toBeNull();
});

test("keys pressed in the window do not reach the page behind it", async () => {
  const behind = vi.fn();
  window.addEventListener("keydown", behind);
  await open();
  screen.getByRole("button", { name: "Close" }).focus();
  await userEvent.keyboard("{Escape}");
  window.removeEventListener("keydown", behind);
  expect(behind).not.toHaveBeenCalled();
});

test("can be opened before signing in, without sending the form", async () => {
  const onUser = vi.fn();
  render(<Login dashboard error="" brand={null} onUser={onUser} onError={vi.fn()} />);
  await userEvent.click(screen.getByRole("button", { name: "About UptimeHMI" }));
  expect(screen.getByText("© 2026 UptimeHMI, an open-source project")).toBeTruthy();
  expect(onUser).not.toHaveBeenCalled();
});
