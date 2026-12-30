import { expect, go, newProject, open, reading, test } from "./station.ts";

let project = "";
test.beforeAll(async () => {
  project = await newProject("operator");
});

test("live values follow the process", async ({ page }) => {
  await open(page, project, "tags");
  const level = async () => Number(await reading(page, "Tank level").getAttribute("title"));
  // The simulated tank rests at its target. A higher one makes the pump fill it.
  const target = page.getByLabel("New Target level");
  await target.fill("90");
  await target.press("Enter");
  const first = await level();
  await expect
    .poll(async () => Math.abs((await level()) - first), { timeout: 20_000 })
    .toBeGreaterThan(0.2);
});

test("a switch on one panel shows on every other panel", async ({ page, context }) => {
  const other = await context.newPage();
  await open(page, project, "overview");
  await open(other, project, "tags");
  const drain = page.locator("main").getByRole("switch", { name: "Drain valve" }).first();
  const before = await drain.getAttribute("aria-checked");
  const after = before === "true" ? "false" : "true";
  await drain.click();
  await expect(drain).toHaveAttribute("aria-checked", after);
  await expect(other.getByRole("switch", { name: "Drain valve" })).toHaveAttribute(
    "aria-checked",
    after,
  );
  await go(other, "audit");
  await expect(other.locator("main")).toContainText(/drain/i);
});

test("a setpoint is written, and one out of range is not", async ({ page }) => {
  await open(page, project, "tags");
  const field = page.getByLabel("New Pump speed");
  await field.fill("55");
  await field.press("Enter");
  await expect(reading(page, "Pump speed")).toHaveText(/^55(\.0)? %/);
  await field.fill("500");
  await field.press("Enter");
  await expect(field).toHaveJSProperty("validity.valid", false);
  await expect(reading(page, "Pump speed")).toHaveText(/^55(\.0)? %/);
});

test("the station itself refuses a value out of range", async ({ page, allow }) => {
  allow(/HTTP 4\d\d .*\/api\/command/);
  await open(page, project, "tags");
  const status = await page.evaluate(async () => {
    const answer = await fetch(`${location.pathname}api/command`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ kind: "write", id: "speed", value: 500, expected: 55 }),
    });
    return answer.status;
  });
  expect(status).toBeGreaterThanOrEqual(400);
  expect(status).toBeLessThan(500);
});

test("full screen hides the menu, and Escape brings it back", async ({ page }) => {
  await open(page, project, "screens");
  await page.getByRole("button", { name: /Full screen/ }).click();
  await expect(page.locator(".rail")).toHaveCount(0);
  await page.getByRole("button", { name: "Water transfer" }).click();
  await expect(page.getByRole("button", { name: "Water transfer" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await page.keyboard.press("Escape");
  await expect(page.locator(".rail")).toBeVisible();
});

test("an operator screen fits the window without scrolling", async ({ page }) => {
  const extra = () =>
    page.evaluate(() => document.documentElement.scrollHeight - window.innerHeight);
  for (const [width, height] of [
    [1920, 1080],
    [1366, 768],
  ]) {
    await page.setViewportSize({ width, height });
    await open(page, project, "screens");
    await expect(page.locator(".sb-item").first()).toBeVisible();
    await expect.poll(extra, `with the menu at ${width}×${height}`).toBeLessThanOrEqual(0);
    await page.getByRole("button", { name: /Full screen/ }).click();
    await expect(page.locator(".rail")).toHaveCount(0);
    await expect.poll(extra, `full screen at ${width}×${height}`).toBeLessThanOrEqual(0);
    await page.keyboard.press("Escape");
  }
});

test("language, theme and menu choices survive a reload", async ({ page }) => {
  await open(page, project, "overview");
  await page.getByLabel("Theme").selectOption("dark");
  await page.getByLabel("Language").selectOption("fr");
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await expect(page.locator("html")).toHaveAttribute("lang", "fr");
  await page.getByRole("button", { name: "Collapse sidebar" }).click();
  await page.reload();
  await expect(page.getByRole("button", { name: "Expand sidebar" })).toBeVisible();
  await expect(page.locator(".rail")).toHaveCount(0);
});

test("the side menu hides by itself when unpinned, and comes back at the left edge", async ({
  page,
}) => {
  await open(page, project, "overview");
  const pin = page.getByRole("button", { name: "Pin the menu" });
  await pin.click();
  await expect(pin).toHaveAttribute("aria-pressed", "false");
  await page.mouse.move(800, 400);
  await expect(page.locator(".rail")).toHaveCount(0);
  await page.mouse.move(2, 400);
  await page.getByRole("button", { name: "Trends" }).click();
  await expect(page).toHaveURL(/#trends/);
  await page.keyboard.press("Escape");
  await expect(page.locator(".rail")).toHaveCount(0);
  await page.getByRole("button", { name: "Expand sidebar" }).click();
  await expect(pin).toHaveAttribute("aria-pressed", "true");
});

test("the side menu is dragged wider, or down to a floating bar of symbols", async ({ page }) => {
  await open(page, project, "overview");
  const rail = page.locator(".rail");
  const drag = async (to: number) => {
    const edge = (await page.getByRole("separator", { name: "Side menu width" }).boundingBox())!;
    await page.mouse.move(edge.x + 3, 300);
    await page.mouse.down();
    await page.mouse.move(to, 300, { steps: 8 });
    await page.mouse.up();
  };
  await drag(300);
  await expect(rail).toHaveJSProperty("offsetWidth", 300);
  await drag(20);
  await expect(rail).toHaveAttribute("data-mini", "true");
  await page.reload();
  await expect(rail).toHaveAttribute("data-mini", "true");
  await page.getByRole("button", { name: "Trends" }).click();
  await expect(page).toHaveURL(/#trends/);
  await drag(240);
  await expect(rail).toHaveAttribute("data-mini", "false");
});

test("a stopped project says so, and comes back by itself", async ({ page, context, allow }) => {
  allow(/HTTP (4|5)\d\d /);
  const own = await newProject("stopping");
  const server = await context.newPage();
  server.on("dialog", (dialog) => void dialog.accept());
  await open(page, own, "overview");
  await server.goto("/projects#control-room");
  await server.getByRole("button", { name: "More for stopping" }).click();
  await server.getByRole("menuitem", { name: "Stop project" }).click();
  await expect(page.getByRole("status")).toContainText(/stopped/i);
  await server.getByRole("button", { name: "Start stopping" }).click();
  await expect(page.locator(".live").first()).toHaveText(/connected/i, { timeout: 30_000 });
});
