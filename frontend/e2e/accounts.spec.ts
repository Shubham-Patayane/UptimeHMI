import type { Page } from "@playwright/test";
import { accountsUrl, freshUrl, password } from "./servers.ts";
import { expect, test } from "./station.ts";

const line = `${accountsUrl}/projects/line-a/`;
test.describe.configure({ mode: "serial" });
test.beforeEach(({ allow }) => allow(/HTTP 401 /));

async function signIn(page: Page, name: string, secret = password(name)) {
  await page.getByPlaceholder("Username").fill(name);
  await page.getByPlaceholder("Password").fill(secret);
  await page.getByRole("button", { name: "Sign in" }).click();
}
const command = (page: Page, body: object) =>
  page.evaluate(
    async ([url, data]) =>
      (
        await fetch(`${url}api/command`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: data,
        })
      ).text(),
    [line, JSON.stringify(body)],
  );

test("a wrong password is refused, and an admin creates a project", async ({ page }) => {
  await page.goto(`${accountsUrl}/projects`);
  await signIn(page, "admin", "not-the-password");
  await expect(page.getByText(/Check your username and password/)).toBeVisible();
  // The server makes repeated attempts wait.
  await page.waitForTimeout(2500);
  await signIn(page, "admin");
  await expect(page.getByRole("heading", { name: "System map" })).toBeVisible();
  await page.getByRole("button", { name: "New project" }).click();
  await page.getByLabel("Project name").fill("Line A");
  await page.getByRole("button", { name: "Create and start" }).click();
  await expect(page.getByRole("link", { name: "Open Line A" })).toBeVisible({ timeout: 30_000 });
  await page.getByRole("button", { name: "Users & roles" }).click();
  await expect(page.getByRole("heading", { name: "Users & roles" })).toBeVisible();
  // Setting the password and removing somebody stand beside each other, below their headings.
  const height = async (name: string) =>
    (await page.getByRole("button", { name }).boundingBox())!.y;
  expect(await height("Remove operator")).toBe(await height("Set password for operator"));
});

test("an operator runs the line but cannot change the project", async ({ page, allow }) => {
  allow(/HTTP 403 /);
  await page.goto(line);
  await signIn(page, "operator");
  const menu = page.getByRole("navigation", { name: "Station" });
  await expect(menu.getByRole("button", { name: "Alarms" })).toBeVisible();
  await expect(menu.getByRole("button", { name: "Screen designer" })).toHaveCount(0);
  await expect(page.getByRole("switch", { name: "Feed pump" }).first()).toBeEnabled();
  // The address bar does not open what the menu hides, and the server checks for itself.
  await page.goto(`${line}#designer`);
  await expect(page.getByRole("button", { name: "Add widget…" })).toHaveCount(0);
  const status = (path: string) => page.evaluate(async (url) => (await fetch(url)).status, path);
  expect(await status(`${line}api/opc/endpoints`)).toBe(403);
  expect(await status("/api/projects")).toBe(403);
});

test("a viewer sees values and can command nothing", async ({ page, allow }) => {
  allow(/HTTP 400 .*\/api\/command/);
  await page.goto(line);
  await signIn(page, "viewer");
  const pump = page.getByRole("switch", { name: "Feed pump" }).first();
  await expect(pump).toBeDisabled();
  const answer = await command(page, { kind: "write", id: "pump", value: false, expected: true });
  expect(answer).toContain("Read-only account");
  await expect(page.locator(".live").first()).toHaveText(/connected/i);
});

test("signing out ends the session", async ({ page }) => {
  await page.goto(line);
  await signIn(page, "operator");
  await page.getByRole("button", { name: "Sign out / Switch user" }).click();
  await expect(page.getByPlaceholder("Username")).toBeVisible();
  await page.reload();
  await expect(page.getByPlaceholder("Username")).toBeVisible();
});

test("the first admin turns on sign-in, then signs out and in", async ({ page }) => {
  await page.goto(`${freshUrl}/projects`);
  // A new installation starts with the demo project.
  await expect(page.getByRole("link", { name: /Hot water & heat pump/ }).first()).toBeVisible();
  await page.getByRole("link", { name: "Set up sign-in" }).click();
  await expect(page.getByText("Sign-in is off")).toBeVisible();
  const first = page.getByRole("form", { name: "Create the first admin" });
  await first.getByLabel("Username").fill("root");
  await first.getByLabel(/^Password/).fill(password("root"));
  await first.getByLabel("Repeat password").fill(password("root"));
  await first.getByRole("button", { name: "Turn on sign-in" }).click();

  await signIn(page, "root");
  await page.getByLabel("Username").fill("eng");
  await page.locator(".users-form select").selectOption("engineer");
  await page.getByLabel(/^Password/).fill(password("eng"));
  await page.getByRole("button", { name: "Add user" }).click();
  await expect(page.getByRole("button", { name: "Set password for eng" })).toBeVisible();

  await page.getByRole("button", { name: "Sign-in log" }).click();
  const log = page.getByRole("region", { name: "Sign-ins" });
  await expect(log).toContainText("root");
  await page.getByRole("button", { name: "Sign out", exact: true }).click();
  await signIn(page, "eng");
  // An engineer works on projects but does not manage users.
  await expect(page.getByRole("button", { name: "New project" })).toBeVisible();
  // The address still asks for the log; an engineer gets the first page instead.
  await expect(page.getByRole("heading", { name: "System map" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Users & roles" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Sign-in log" })).toHaveCount(0);
});

test("the demo project moves to a PLC at another address", async ({ page }) => {
  page.on("dialog", (dialog) => void dialog.accept());
  await page.goto(`${freshUrl}/projects`);
  await signIn(page, "root");
  await expect(page.getByRole("button", { name: "New project" })).toBeVisible();
  const { id } = await page.evaluate(async () => {
    const [project] = (await (await fetch("/api/projects")).json()) as { id: string }[];
    await fetch("/api/projects", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "start", id: project.id }),
    });
    return project;
  });
  await page.goto(`${freshUrl}/projects/${id}/#opc`);
  await page.getByRole("button", { name: /^Settings of/ }).click();
  await page.getByLabel("Address", { exact: true }).fill("192.0.2.10:4848/uptimehmi");
  await page.getByRole("button", { name: "Save name and address" }).click();
  const moved = page.locator(".plc-rows .row-line", { hasText: "192.0.2.10:4848/uptimehmi" });
  await expect(moved).toBeVisible();
  await expect(page.getByRole("button", { name: "Connect", exact: true })).toBeEnabled();
  await page.reload();
  await expect(moved).toBeVisible();
  // Its presets, alarms, scripts and calculated tags still know their tags.
  await page.goto(`${freshUrl}/projects/${id}/#recipes`);
  await expect(page.getByRole("button", { name: "Remove Eco" })).toBeVisible();
});
