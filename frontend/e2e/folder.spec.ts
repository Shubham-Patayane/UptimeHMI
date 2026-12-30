import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, newProject, open, test } from "./station.ts";

test("a project is kept in a folder, and a version from there is loaded", async ({ page }) => {
  const folder = mkdtempSync(join(tmpdir(), "uptimehmi-folder-"));
  const file = join(folder, "project.json");
  page.on("dialog", (dialog) => void dialog.accept());
  try {
    await open(page, await newProject("folder"), "project");
    const card = page.getByRole("region", { name: "Project folder" });
    await card.getByLabel("Folder on the server PC").fill(folder);
    await card.getByRole("button", { name: "Use this folder" }).click();
    await expect(card.getByText("The folder is up to date.")).toBeVisible();
    // What `git pull` does: another version of the file.
    const project = JSON.parse(readFileSync(file, "utf8")) as { name: string };
    writeFileSync(file, JSON.stringify({ ...project, name: "Pulled line" }, null, 2));
    await card.getByRole("button", { name: "Load from folder" }).click({ timeout: 15_000 });
    await expect(card.getByText("The folder is up to date.")).toBeVisible();
    await expect(page.getByLabel("Project name")).toHaveValue("Pulled line");
    // A rename in the app goes the other way.
    await page.getByLabel("Project name").fill("Renamed here");
    await page.getByRole("button", { name: "Rename" }).click();
    await expect
      .poll(() => readFileSync(file, "utf8"), { timeout: 10_000 })
      .toContain("Renamed here");
    await card.getByRole("button", { name: "Stop using this folder" }).click();
    await expect(card.getByLabel("Folder on the server PC")).toBeVisible();
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
});
