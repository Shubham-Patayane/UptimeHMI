import { Line } from "./mainPc.ts";
import { standbyUrl } from "./servers.ts";
import { expect, newProject, test } from "./station.ts";

test("the main PC carries on without the server, and the window goes back to it", async ({
  page,
  allow,
}) => {
  test.setTimeout(150_000);
  // The server is killed on purpose, and a project that starts answers "not yet".
  allow(/ERR_|Failed to fetch|WebSocket|HTTP 40[139]/);
  // A message on its way while its stream closes is refused; the next stream sends it again.
  allow(/HTTP 400 .*stream\/scope/);
  const line = new Line();
  try {
    await line.startServer();
    const launch = await line.startClient();
    const project = await newProject("standby", standbyUrl);

    await page.goto(`${project}#overview&${launch}`);
    await page.getByRole("button", { name: "Set up the main PC" }).click();
    const card = page.getByRole("region", { name: "Main PC" });
    await card.getByRole("button", { name: /^Make this PC the main PC/ }).click();
    await expect(card.getByText("Line PC is now the main PC.")).toBeVisible();
    await expect(card.getByText("Runs on · Line PC (this PC)")).toBeVisible();
    // Until this PC has its copy and this window has its key.
    await expect
      .poll(() => page.evaluate(() => sessionStorage.getItem("uptimehmi-own-pages")), {
        timeout: 60_000,
      })
      .toBeTruthy();
    await page.evaluate(() => {
      location.hash = "screens";
    });

    await line.killServer();
    await page.waitForURL((url) => url.origin !== standbyUrl, { timeout: 30_000 });
    await expect(page.getByText("The server is off. This PC carries on.")).toBeVisible();
    await expect(page.locator(".live").first()).toHaveText(/connected/i);
    expect(new URL(page.url()).hash).toBe("#screens");
    await expect(page.getByRole("button", { name: "Data logging" })).toHaveCount(0);

    await line.startServer();
    await page.getByRole("button", { name: "Go back to the server" }).click({ timeout: 40_000 });
    await page.waitForURL(`${project}#screens`);
    await expect(page.locator(".live").first()).toHaveText(/connected/i, { timeout: 30_000 });
  } finally {
    await line.close();
  }
});
