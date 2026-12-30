import type { Page } from "@playwright/test";
import { expect, go, newProject, open, reading, test } from "./station.ts";

test("a PLC variable is browsed, mapped and shown live", async ({ page }) => {
  await open(page, await newProject("plc"), "opc");
  await page.getByRole("button", { name: "Connect", exact: true }).click();
  await expect(page.locator(".ua-online").first()).toBeVisible({ timeout: 20_000 });
  const tree = page.locator(".ua-tree");
  await tree.getByRole("button", { name: /UptimeHmi/ }).click();
  await tree.getByRole("button", { name: /TankTemp/ }).click();
  await page.getByLabel("Label", { exact: true }).fill("Cylinder");
  await page.getByRole("button", { name: "Add mapping" }).click();
  await expect(tree.getByRole("button", { name: /TankTemp.*Mapped/ })).toBeVisible();
  // The list stays in the same folder, ready for the next variable.
  await go(page, "tags");
  await expect(reading(page, "Cylinder")).toHaveText(/\d/);
  // Mapped without permission to write, so the panel offers no control for it.
  await expect(page.getByLabel("New Cylinder")).toHaveCount(0);
});

test("a Modbus device is connected, read, scaled and written", async ({ page, allow }) => {
  allow(/HTTP 400 .*modbus\/probe/);
  await open(page, await newProject("modbus"), "opc");
  await page.getByLabel("Connection").selectOption("modbus");
  await page.getByLabel("Device address").fill("127.0.0.1");
  await page.getByLabel("Port", { exact: true }).fill("5999");
  await page.getByRole("button", { name: "Test connection" }).click();
  await expect(page.getByRole("alert")).toContainText("127.0.0.1");
  await page.getByLabel("Port", { exact: true }).fill("5020");
  await page.getByRole("button", { name: "Test connection" }).click();
  await expect(page.getByText("The device answers.")).toBeVisible();
  await page.getByRole("button", { name: "Save device" }).click();

  const label = page.getByLabel("Label", { exact: true });
  await label.fill("Heater");
  await page.getByLabel("Multiply by").fill("0.1");
  await page.getByText("Allow writes from HMI").click();
  await page.getByRole("button", { name: "Read once" }).click();
  await expect(page.getByText(/The device holds \d+/)).toBeVisible();
  await page.getByRole("button", { name: "Add tag" }).click();
  await expect(page.getByRole("button", { name: "Edit Heater" })).toBeVisible();

  await label.fill("Boiler outlet");
  await page.getByLabel("Where the device keeps it").selectOption("input");
  await page.getByLabel("Address", { exact: true }).fill("1");
  await page.getByLabel("Number format").selectOption("float32");
  await page.getByRole("button", { name: "Add tag" }).click();
  await expect(page.locator(".ua-online").first()).toBeVisible();

  await go(page, "tags");
  await expect(reading(page, "Boiler outlet")).toHaveText(/^\d\d/);
  await page.getByLabel("New Heater").fill("51.5");
  await page.getByLabel("New Heater").press("Enter");
  await expect(reading(page, "Heater")).toHaveText(/^51\.5/);
});

test("the simulated tank fills a page with one click", async ({ page }) => {
  await open(page, await newProject("tank"), "opc");
  await page.getByLabel("Connection").selectOption("modbus");
  await page.getByRole("button", { name: "use the simulated tank" }).click();
  await expect(page.getByRole("button", { name: "Edit Pump speed" })).toBeVisible();
  // The list on this page shows live values, not only the pages made from it.
  await expect(page.locator(".modbus-tag", { hasText: "Tank level" })).toContainText(
    /\d+(\.\d+)? %$/,
  );
  await expect(page.getByText("No signal")).toHaveCount(0);
  await page.getByRole("button", { name: /Generate operator page \(9\)/ }).click();
  await expect(page.getByText("Tank temperature").first()).toBeVisible();
  await expect(page.getByText("Modbus", { exact: true }).first()).toBeVisible();
});

test("one project reads several Modbus devices", async ({ page }) => {
  await open(page, await newProject("meters"), "opc");
  await page.getByLabel("Connection").selectOption("modbus");
  await page.getByRole("button", { name: "use the simulated tank" }).click();
  await page.getByRole("button", { name: "Add device" }).click();
  // Nothing listens there: the first device keeps working.
  await page.getByLabel("Device name").fill("Meter");
  await page.getByLabel("Device address").fill("127.0.0.1");
  await page.getByLabel("Port", { exact: true }).fill("5999");
  await page.getByRole("button", { name: "Save device" }).click();
  await page
    .locator("label", { hasText: /^Device(?! )/ })
    .locator("select")
    .selectOption({ label: "Meter" });
  await page.getByLabel("Label", { exact: true }).fill("Energy");
  await page.getByRole("button", { name: "Add tag" }).click();
  const device = (name: string) =>
    page.locator(".modbus-tag", { has: page.getByRole("button", { name: `Edit device ${name}` }) });
  await expect(device("Meter")).toContainText("No connection");
  await expect(device("Simulated tank")).toContainText("Online");
  await expect(page.locator(".modbus-tag", { hasText: "Tank level" })).toContainText(/\d %$/);
});

/** Adds a PLC by name and address; an administrator allows the address at the same time. */
async function addPlc(page: Page, name: string, address: string) {
  await page.getByRole("button", { name: "Add PLC" }).click();
  const form = page.getByRole("form", { name: "Add a PLC" });
  await form.getByLabel("Name").fill(name);
  await form.getByLabel("Address").fill(address);
  await form.getByRole("button", { name: "Add to this project" }).click();
  await expect(page.getByRole("region", { name: `Settings of ${name}` })).toBeVisible();
}

test("a real PLC gets a name, a sign-in and a test on the page", async ({ page }) => {
  await open(page, await newProject("allow"), "opc");
  await addPlc(page, "Boiler house", "192.0.2.10");
  await expect(page.getByText("PLCs of this project · 1")).toBeVisible();
  const row = page.locator(".plc-rows .row-line", { hasText: "Boiler house" });
  await expect(row).toContainText("192.0.2.10:4840");
  await expect(page.getByRole("button", { name: "Connect", exact: true })).toBeEnabled();

  await page.getByRole("button", { name: "Set PLC sign-in" }).click();
  await page.getByLabel("PLC user name").fill("hmi");
  await page.getByLabel("PLC password").fill("secret");
  await page.getByRole("button", { name: "Save PLC sign-in" }).click();
  await expect(page.getByText("Signs in as hmi")).toBeVisible();
  await expect(row).toContainText("hmi");
  await page.getByRole("button", { name: "Test connection" }).click();
  await expect(page.getByRole("status")).toContainText("Cannot read endpoint", { timeout: 20_000 });
  await page.locator("summary", { hasText: "This server's certificate" }).click();
  await page.getByRole("button", { name: "Create a new certificate" }).waitFor();
  await expect(
    page.getByRole("link", { name: "Download this server's certificate" }),
  ).toBeVisible();
});

test("a second PLC that does not answer leaves the first one alone", async ({ page }) => {
  await open(page, await newProject("two-plcs"), "opc");
  const mapped = (label: string) => page.locator(".mapped-tags .row-line", { hasText: label });
  await page.getByRole("button", { name: "Connect", exact: true }).click();
  await expect(page.locator(".ua-online").first()).toBeVisible({ timeout: 20_000 });
  const tree = page.locator(".ua-tree");
  await tree.getByRole("button", { name: /UptimeHmi/ }).click();
  await tree.getByRole("button", { name: /TankTemp/ }).click();
  await page.getByRole("button", { name: "Add mapping" }).click();
  await expect(mapped("TankTemp").locator(".mapped-value")).toHaveText(/\d/);

  // Added while connected: the first session stays, and its value with it.
  await addPlc(page, "Chiller", "192.0.2.10");
  await expect(page.getByText("1 of 2 online")).toBeVisible();
  await page.getByLabel("Add tags from").selectOption({ label: "Chiller" });
  await page.getByLabel("NodeId").fill("ns=2;s=Speed");
  await page.getByLabel("Label", { exact: true }).fill("Line speed");
  await page.getByRole("button", { name: "Add mapping" }).click();
  const other = mapped("Line speed");
  await expect(other).toContainText("Chiller");
  await expect(other.locator(".mapped-value")).not.toHaveText(/\d/);
  await expect(mapped("TankTemp").locator(".mapped-value")).toHaveText(/\d/);
  const remove = page.getByRole("button", { name: "Remove Chiller from this project" });
  await expect(remove).toBeDisabled();
  page.on("dialog", (dialog) => void dialog.accept());
  await page.getByRole("button", { name: "Remove Line speed" }).click();
  await remove.click();
  await expect(remove).toHaveCount(0);
  await expect(mapped("TankTemp").locator(".mapped-value")).toHaveText(/\d/);
});

test("all variables of a PLC are found and added at once", async ({ page }) => {
  await open(page, await newProject("plc-find"), "opc");
  await page.getByRole("button", { name: "Connect", exact: true }).click();
  await expect(page.locator(".ua-online").first()).toBeVisible({ timeout: 20_000 });
  await page.getByRole("button", { name: "Find all" }).click();
  await page.getByLabel("Search variables").fill("tank");
  await page.getByRole("button", { name: /^Select all/ }).click();
  await page.getByRole("button", { name: /^Add \d+ tags?$/ }).click();
  const added = page.locator(".row-line", { hasText: "ns=1;s=TankTemp" });
  await expect(added.first()).toBeVisible();
  await go(page, "tags");
  await expect(reading(page, "TankTemp")).toHaveText(/\d/);
});
