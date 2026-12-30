import { expect, request, test as base, type Page } from "@playwright/test";
import { projectsUrl } from "./servers.ts";

/** Every test fails on a script error, a console error or a refused request, unless it expects one. */
export const test = base.extend<{ allow: (problem: RegExp) => void }>({
  allow: [
    async ({ context }, use) => {
      const problems: string[] = [];
      const allowed: RegExp[] = [];
      context.on("page", (page) => {
        page.on("pageerror", (error) => problems.push(`Script error: ${error.message}`));
        page.on("console", (message) => {
          // Failed requests are listed with their address below.
          if (message.type() === "error" && !message.text().startsWith("Failed to load resource"))
            problems.push(`Console: ${message.text()}`);
        });
        page.on("response", (response) => {
          if (response.status() >= 400)
            problems.push(`HTTP ${response.status()} ${response.url()}`);
        });
      });
      await use((problem) => allowed.push(problem));
      expect(problems.filter((text) => !allowed.some((rule) => rule.test(text)))).toEqual([]);
    },
    { auto: true },
  ],
});
export { expect };

/** Creates a running project that only the calling test file uses. Returns its address. */
export async function newProject(name: string, server = projectsUrl): Promise<string> {
  // A retried file starts over with a fresh project.
  const id = `${name}-${Date.now().toString(36)}`;
  const api = await request.newContext({
    baseURL: server,
    extraHTTPHeaders: { Origin: server },
  });
  const made = await api.post("/api/projects", { data: { action: "create", id, name } });
  expect(made.ok(), await made.text()).toBe(true);
  await expect
    .poll(
      async () => {
        const list = (await (await api.get("/api/projects")).json()) as {
          id: string;
          state: string;
        }[];
        return list.find((project) => project.id === id)?.state;
      },
      { timeout: 30_000 },
    )
    .toBe("running");
  await api.dispose();
  return `${server}/projects/${id}/`;
}

/** Opens one page of a project and waits for live values. */
export async function open(page: Page, project: string, view: string) {
  // The designer says first that controls are disabled there. Whenever it does, accept it.
  const accept = page.getByRole("button", { name: "Start editing" });
  await page.addLocatorHandler(accept, () => accept.click());
  await page.goto(`${project}#${view}`);
  await expect(page.locator(".live").first()).toHaveText(/connected/i);
}

export const go = (page: Page, view: string) =>
  page.evaluate((hash) => {
    location.hash = hash;
  }, view);

/** The value the station holds, as the tag monitor or PLC connection reports it. */
export const reading = (page: Page, label: string) =>
  page.locator(".setting, .tag-row", { hasText: label }).locator("strong.mono");
