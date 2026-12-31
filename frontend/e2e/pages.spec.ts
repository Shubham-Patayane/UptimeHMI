import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import { expect, go, newProject, open, test } from "./station.ts";

const views = [
  "overview",
  "screens",
  "trends",
  "alarms",
  "datalog",
  "reports",
  "recipes",
  "sequences",
  "logic",
  "opc",
  "tags",
  "designer",
  "audit",
  "project",
];
const themes = ["light", "dark", "slate", "contrast", "uptimehmi"];
const sizes = { desktop: [1440, 900], tablet: [1024, 768], phone: [390, 844] } as const;

let project = "";
test.beforeAll(async () => {
  project = await newProject("pages");
});

for (const [name, [width, height]] of Object.entries(sizes))
  test(`every page fits a ${name}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await open(page, project, "overview");
    for (const view of views) {
      await go(page, view);
      await expect(page.locator("main")).not.toBeEmpty();
      const extra = () =>
        page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      await expect.poll(extra, `${view} is wider than the ${name}`).toBeLessThanOrEqual(1);
    }
  });

/** Readable contrast, names on controls, valid roles. Operator screens are drawn by the project. */
async function accessible(page: Page, where: string) {
  const { violations } = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa"])
    .exclude(".sb-stage-frame")
    .analyze();
  const found = violations.flatMap((rule) =>
    rule.nodes.map((node) => `${where}: ${rule.id} ${node.target.join(" ")}`),
  );
  expect.soft(found).toEqual([]);
}

for (const theme of themes)
  test(`every page is readable in ${theme}`, async ({ page }) => {
    await page.addInitScript((key) => localStorage.setItem("theme", key), theme);
    await open(page, project, "overview");
    for (const view of views) {
      await go(page, view);
      await expect(page.locator("main")).not.toBeEmpty();
      await accessible(page, view);
    }
  });

const popups: [string, string, RegExp][] = [
  ["alarms", "form", /^Add rule/],
  ["alarms", "form", /^Shelve/],
  ["reports", ".reports-form", /New report/],
  ["logic", "form", /Add tag/],
  ["logic", "form", /Add script/],
  ["designer", "[role=dialog]", /Add widget/],
  ["designer", ".sb-translations", /Translations/],
  ["project", "form.file", /New theme/],
];
for (const theme of ["light", "dark"])
  test(`every form is readable in ${theme}`, async ({ page }) => {
    await page.addInitScript((key) => localStorage.setItem("theme", key), theme);
    for (const [view, form, name] of popups) {
      await open(page, project, view);
      // The address differs only after the #, so a form left open would otherwise stay.
      await page.reload();
      await page.getByRole("button", { name }).first().click();
      await expect(page.locator(form).first()).toBeVisible();
      await accessible(page, `${view} ${name.source}`);
    }
  });

for (const theme of ["light", "dark"])
  test(`the About window shows the license in ${theme}`, async ({ page }) => {
    await page.addInitScript((key) => localStorage.setItem("theme", key), theme);
    await open(page, project, "overview");
    await page.getByRole("button", { name: "About UptimeHMI" }).click();
    const about = page.getByRole("dialog", { name: "UptimeHMI" });
    await expect(about).toContainText("© 2026 UptimeHMI, an open-source project");
    await about.getByRole("button", { name: "Notices and additional terms" }).click();
    await expect(about.getByRole("region")).toContainText("Name and logo as author attribution");
    await about.getByRole("button", { name: "License", exact: true }).click();
    await expect(about.getByRole("region")).toContainText("GNU AFFERO GENERAL PUBLIC LICENSE");
    await accessible(page, "about");
    await page.keyboard.press("Escape");
    await expect(about).toBeHidden();
  });

test("a project is deleted after typing delete/ and its name", async ({ page }) => {
  await newProject("trash");
  await page.goto("/projects#control-room");
  const row = page.getByRole("heading", { name: "trash", exact: true });
  const more = page.getByRole("button", { name: "More for trash" });
  await row.getByRole("button").click();
  await expect(page.getByRole("img", { name: "Start page of trash" })).toBeVisible();
  await more.click();
  await expect(page.getByRole("menuitem", { name: /^Delete/ })).toBeDisabled();
  await accessible(page, "project menu");
  page.once("dialog", (question) => question.accept());
  await page.getByRole("menuitem", { name: "Stop project" }).click();
  await expect(page.getByRole("button", { name: "Start trash" })).toBeEnabled({ timeout: 15_000 });
  await more.click();
  await page.getByRole("menuitem", { name: "Delete project" }).click();
  const dialog = page.getByRole("dialog", { name: "Delete project" });
  const confirm = dialog.getByRole("button", { name: "Delete this project" });
  await expect(confirm).toBeDisabled();
  await accessible(page, "delete project");
  await dialog.getByLabel(/to confirm/).fill("delete/trash");
  await confirm.click();
  await expect(dialog).toBeHidden();
  await page.reload();
  await expect(page.getByRole("heading", { name: "Control room" })).toBeVisible();
  await expect(page.locator(".uptime-board")).toBeVisible();
  await expect(row).toHaveCount(0);
});

const serverPages = ["map", "control-room", "users", "usage-ping", "problem-report"];
for (const [name, [width, height]] of Object.entries(sizes))
  test(`every page of the server fits a ${name}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.goto("/projects");
    for (const view of serverPages) {
      await go(page, view);
      await expect(page.locator("main .card").first()).toBeVisible();
      const extra = () =>
        page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      await expect.poll(extra, `${view} is wider than the ${name}`).toBeLessThanOrEqual(1);
    }
  });

for (const theme of themes)
  test(`every page of the server is readable in ${theme}`, async ({ page }) => {
    await page.addInitScript((key) => localStorage.setItem("theme", key), theme);
    await page.goto("/projects");
    for (const view of serverPages) {
      await go(page, view);
      await expect(page.locator("main .card").first()).toBeVisible();
      await accessible(page, view);
    }
  });

test("the system map leads to a project and draws its lines", async ({ page, context }) => {
  await page.goto("/projects");
  const map = page.getByRole("region", { name: "Connections" });
  await expect(map.locator("svg path").first()).toBeAttached();
  const opened = context.waitForEvent("page");
  await map.getByRole("link", { name: /^pages/ }).click();
  await expect((await opened).locator(".live").first()).toHaveText(/connected/i);
});
