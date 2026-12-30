import { readFileSync } from "node:fs";
import type { Locator } from "@playwright/test";
import { expect, go, newProject, open, reading, test } from "./station.ts";

let project = "";
test.beforeAll(async () => {
  project = await newProject("engineer");
});
test.beforeEach(({ page }) => {
  page.on("dialog", (dialog) => void dialog.accept());
});

test("a widget is added, moved, published and shown to operators", async ({ page, context }) => {
  const operator = await context.newPage();
  await open(operator, project, "screens");
  await open(page, project, "designer");
  await page.getByRole("button", { name: "Add page" }).first().click();
  await page.getByRole("button", { name: "Add widget…" }).click();
  await page.getByRole("searchbox", { name: "Search widgets" }).fill("dial gauge");
  await page.locator(".sb-modal-card").first().click();

  const status = page.getByLabel("Canvas status");
  const box = (await page.locator(".sb-stage-frame .sb-item").first().boundingBox())!;
  const before = await status.textContent();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + 120, box.y + box.height / 2 + 80, { steps: 5 });
  await page.mouse.up();
  await expect(status).not.toHaveText(before!);

  await page.getByLabel("Label", { exact: true }).first().fill("Boiler");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("Project published to all panels")).toBeVisible();

  await operator.getByRole("group", { name: "Screen pages" }).getByRole("button").last().click();
  await expect(operator.locator(".sb-stage-frame")).toContainText("Boiler");
  await expect(operator.locator(".sb-stage-frame")).toContainText(/\d/);
});

test("a widget can be parked beside the page, and operators do not see it", async ({
  page,
  context,
}) => {
  await open(page, project, "designer");
  await page.getByRole("button", { name: "Add page" }).first().click();
  await page.getByRole("button", { name: "Add widget…" }).click();
  await page.getByRole("searchbox", { name: "Search widgets" }).fill("dial gauge");
  await page.locator(".sb-modal-card").first().click();
  await page.getByLabel("Label", { exact: true }).first().fill("Spare gauge");

  // Hold it at the left edge of the workspace: the room around the page scrolls into view.
  const item = page.locator(".sb-stage-frame .sb-item");
  const box = (await item.boundingBox())!;
  const room = (await page.locator(".sb-workspace").boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(room.x + 2, box.y + box.height / 2, { steps: 5 });
  await expect(item).toHaveAttribute("data-parked", "true");
  await page.mouse.up();
  await expect(page.getByLabel("Canvas status")).toContainText("1 off page");
  await expect(item).toBeInViewport();

  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("Project published to all panels")).toBeVisible();
  const operator = await context.newPage();
  await open(operator, project, "screens");
  await operator.getByRole("group", { name: "Screen pages" }).getByRole("button").last().click();
  await expect(operator.getByText("No widgets on this page.")).toBeVisible();
  await expect(operator.getByText("Spare gauge")).toHaveCount(0);

  // It is still there in the designer, and can be brought back.
  await page.reload();
  await page.getByRole("group", { name: "Screen pages" }).getByRole("button").last().click();
  await expect(item).toHaveAttribute("data-parked", "true");
});

test("the phone button previews the page without changing it", async ({ page }) => {
  await open(page, project, "designer");
  const status = page.getByLabel("Canvas status");
  const size = await status.getByText(/^\d+ × \d+$/).textContent();
  await page.getByRole("button", { name: /^Preview Phone/ }).click();
  await expect(page.locator(".sb-device")).toHaveCSS("width", "390px");
  const adapt = page.getByRole("button", { name: "Rearrange it for small screens" });
  await adapt.click();
  await expect(page.locator(".sb-device [data-device=phone]")).toBeVisible();
  await expect(adapt).toHaveCount(0);
  await page.getByRole("button", { name: "Edit", exact: true }).click();
  await expect(status.getByText(size!, { exact: true })).toBeVisible();
});

test("undo brings back a deleted widget", async ({ page }) => {
  await open(page, project, "designer");
  const items = page.locator(".sb-stage-frame .sb-item");
  const count = await items.count();
  await items.first().click();
  await page.keyboard.press("Delete");
  await expect(items).toHaveCount(count - 1);
  await page.keyboard.press("Control+z");
  await expect(items).toHaveCount(count);
  await expect(page.getByRole("button", { name: "Save", exact: true })).toBeDisabled();
});

test("an alarm is raised, seen everywhere and acknowledged", async ({ page }) => {
  await open(page, project, "alarms");
  await page.getByRole("button", { name: "Add rule" }).click();
  await page.getByLabel("Alarm label").fill("Any level");
  await page.getByLabel(/^Threshold/).fill("1");
  await page.getByRole("button", { name: "Publish rule" }).click();
  await go(page, "trends");
  const banner = page.locator(".alarm-banner");
  await expect(banner).toContainText("Any level");
  await expect(page.getByRole("button", { name: /Alarms \(\d+\)/ })).toBeVisible();
  await banner.getByRole("button").click();
  await page.getByRole("button", { name: /^Acknowledge Any level/ }).click();
  await expect(page.locator("main")).toContainText(/Acknowledged by/);
  await page.getByRole("button", { name: "Remove Any level" }).click();
  await expect(page.locator("main")).toContainText("Rule removed");
});

test("a calculated tag gets a live value", async ({ page }) => {
  await open(page, project, "logic");
  await page.getByRole("button", { name: "Add tag" }).click();
  await page.getByLabel("Label", { exact: true }).fill("Double level");
  await page.getByLabel("Maximum").fill("200");
  await page.getByLabel("Expression").fill("level * 2");
  await expect(page.locator(".logic-preview")).toContainText(/Live preview · \d/);
  await page.getByRole("button", { name: "Publish" }).click();
  await go(page, "tags");
  await expect(reading(page, "Double level")).toHaveText(/\d/);
});

test("a sequence starts, locks manual control and stops", async ({ page }) => {
  await open(page, project, "sequences");
  const status = page.locator(".seq-status");
  await page.getByRole("button", { name: "Start", exact: true }).click();
  await expect(status).toHaveAttribute("data-status", "running");
  await go(page, "tags");
  await expect(page.getByText(/^Sequence running/)).toBeVisible();
  await expect(page.getByRole("switch", { name: "Feed pump" })).toBeDisabled();
  await go(page, "sequences");
  await page.getByRole("button", { name: "Stop", exact: true }).click();
  await expect(status).toHaveAttribute("data-status", "stopped");
  await go(page, "tags");
  await expect(page.getByRole("switch", { name: "Feed pump" })).toBeEnabled();
});

test("settings are saved as a preset and applied again", async ({ page }) => {
  await open(page, project, "tags");
  const speed = page.getByLabel("New Pump speed");
  await speed.fill("44");
  await speed.press("Enter");
  await expect(reading(page, "Pump speed")).toHaveText(/^44/);
  await go(page, "recipes");
  await page.getByLabel("Preset name").last().fill("Quiet");
  await expect(page.locator(".preset-now")).toContainText("pump speed 44%");
  await page.getByRole("button", { name: "Save as preset" }).click();
  const preset = page.locator(".row-line", { hasText: "Quiet" });
  await expect(preset).toContainText("Pump 44%");
  await go(page, "tags");
  await speed.fill("80");
  await speed.press("Enter");
  await expect(reading(page, "Pump speed")).toHaveText(/^80/);
  await go(page, "recipes");
  await preset.getByRole("button", { name: "Apply" }).click();
  await go(page, "tags");
  await expect(reading(page, "Pump speed")).toHaveText(/^44/);
});

test("a report is made, run and shown", async ({ page, allow }) => {
  // The report is shown in a frame that may not run scripts, and the browser says so.
  allow(/Blocked script execution in 'about:srcdoc'/);
  await open(page, project, "reports");
  await page.getByRole("button", { name: "New report" }).click();
  await page.getByRole("textbox", { name: "Name" }).fill("Shift log");
  await page.getByRole("button", { name: "Save report" }).click();
  await expect(page.locator(".row-line", { hasText: "Shift log" })).toBeVisible();
  await page
    .locator(".btn.primary", { hasText: /Run|Preview|Generate/ })
    .first()
    .click();
  await expect(page.frameLocator("iframe").locator("body")).toContainText("Shift log");
});

test("a project is exported, and only a complete one is imported", async ({ page }) => {
  await open(page, project, "project");
  const [file] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Export JSON" }).click(),
  ]);
  const saved = JSON.parse(readFileSync(await file.path(), "utf8"));
  const pick = (data: unknown) =>
    page
      .locator("section", { hasText: "Station project" })
      .getByLabel("Import JSON")
      .setInputFiles({
        name: "project.json",
        mimeType: "application/json",
        buffer: Buffer.from(JSON.stringify(data)),
      });
  await pick({ name: "Half" });
  await expect(page.getByText("Not a complete UptimeHMI project.")).toBeVisible();
  await pick({ ...saved, name: "Imported line" });
  await expect(page).toHaveTitle(/^Imported line/);
});

test("a theme made here reaches the other panels", async ({ page, context }) => {
  const other = await context.newPage();
  await open(other, project, "overview");
  await open(page, project, "project");
  await page.getByRole("button", { name: "New theme" }).click();
  await page.getByLabel("Copy colours from").selectOption("dark");
  await page.getByLabel("Accent colour code").fill("#ffb000");
  await page.getByLabel("Theme name").fill("Night shift");
  await page.getByRole("button", { name: "Save theme" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "project:night-shift");
  await other.getByLabel("Theme").selectOption({ label: "Night shift" });
  await expect(other.locator("html")).toHaveCSS("--accent", "#ffb000");
});

test("a drawn pipe can be changed afterwards", async ({ page }) => {
  await open(page, project, "designer");
  await page.getByRole("button", { name: "Add page" }).first().click();
  await page.getByRole("button", { name: "Draw pipe" }).click();
  const frame = (await page.locator(".sb-stage-frame").boundingBox())!;
  const at = (x: number, y: number) =>
    [frame.x + frame.width * x, frame.y + frame.height * y] as const;
  await page.mouse.click(...at(0.2, 0.3));
  await page.mouse.click(...at(0.6, 0.3));
  await page.keyboard.press("Enter");

  const points = page.getByRole("button", { name: /^Pipe point/ });
  const route = () =>
    points.evaluateAll((all) => all.map((p) => `${p.getAttribute("cx")},${p.getAttribute("cy")}`));
  const drag = async (from: Locator, to: readonly [number, number]) => {
    const box = (await from.boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(...to, { steps: 5 });
    await page.mouse.up();
  };
  await expect(points).toHaveCount(2);
  const [first, last] = await route();

  // An end moves, the other end stays.
  await drag(points.last(), at(0.7, 0.6));
  await expect.poll(async () => (await route())[1]).not.toBe(last);
  expect((await route())[0]).toBe(first);

  // The + in the middle becomes a bend, and one undo takes it away again.
  await drag(page.locator(".sb-add-bend"), at(0.3, 0.7));
  await expect(points).toHaveCount(3);
  await page.keyboard.press("Control+z");
  await expect(points).toHaveCount(2);
  await drag(page.locator(".sb-add-bend"), at(0.3, 0.7));
  await expect(points).toHaveCount(3);

  // The keyboard moves a point; a double-click removes one.
  await points.nth(1).focus();
  const before = (await route())[1];
  await page.keyboard.press("ArrowDown");
  await expect.poll(async () => (await route())[1]).not.toBe(before);
  const kept = await route();
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("Project published to all panels")).toBeVisible();
  expect(await route()).toEqual(kept);
  await points.nth(1).dblclick();
  await expect(points).toHaveCount(2);
});

test("the designer opens after its notice is accepted", async ({ page }) => {
  await page.goto(`${project}#designer`);
  const notice = page.getByRole("dialog", { name: "Before you edit" });
  await expect(notice).toContainText("Controls are disabled in the designer");
  await notice.getByRole("button", { name: "Start editing" }).click();
  await expect(notice).toBeHidden();
  await expect(page.getByRole("complementary", { name: "Properties" })).toContainText(
    "Show or hide",
  );
});

test("the designer moves to its own window and back", async ({ page, context }) => {
  await open(page, project, "designer");
  await expect(page.getByLabel("Canvas status")).toContainText("No issues");
  const opening = context.waitForEvent("page");
  await page.getByRole("button", { name: "Open in its own window" }).click();
  const own = await opening;
  // The first window keeps showing the screens, so there is one editor.
  await expect(page).toHaveURL(/#screens$/);
  await own.getByRole("button", { name: "Start editing" }).click();
  await expect(own.getByRole("complementary", { name: "Properties" })).toBeVisible();
  await expect(own.locator(".rail, .top")).toHaveCount(0);

  // What is saved there shows here.
  await own.getByRole("button", { name: "Page", exact: true }).click();
  const name = own.getByLabel("Page name");
  await name.fill("Second screen");
  await expect(own.getByText("Unsaved", { exact: true })).toBeVisible();
  await own.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("button", { name: "Second screen" })).toBeVisible();

  await own.getByRole("button", { name: "Full screen", exact: true }).click();
  await own.getByRole("button", { name: "Exit full screen" }).click();
  await expect(own.getByRole("button", { name: "Full screen", exact: true })).toBeVisible();
});
