import { globSync, readFileSync } from "node:fs";
import { isBuiltin } from "node:module";
import { fileURLToPath } from "node:url";
import { expect, test } from "vitest";
import ts from "typescript";

const root = new URL("../../../", import.meta.url);

/** What each layer may import. A layer never reaches up, so a widget cannot depend on the app. */
const layers: Record<string, string[]> = {
  "packages/model": [],
  "packages/station-client": ["model"],
  "packages/widget-sdk": ["model"],
  "packages/screens": ["model", "station-client", "widget-sdk"],
  "apps/hmi": ["model", "station-client", "widget-sdk", "screens"],
  "widget-packs": ["widget-sdk"],
};

test.each(Object.entries(layers))("%s imports only the layers below it", (layer, allowed) => {
  const source = layer === "widget-packs" ? layer : `${layer}/src`;
  const files = globSync(`${source}/**/*.{ts,tsx}`, {
    cwd: fileURLToPath(root),
    exclude: (name) => name === "node_modules",
  });
  expect(files.length).toBeGreaterThan(0);
  for (const file of files) {
    const text = readFileSync(new URL(file.replaceAll("\\", "/"), root), "utf8");
    for (const { fileName: id } of ts.preProcessFile(text, true, true).importedFiles) {
      const own = id.match(/^@uptimehmi\/([^/]+)/)?.[1];
      if (own) expect(allowed, `${file} imports ${id}`).toContain(own);
      if (id.startsWith(".")) {
        const target = new URL(id, new URL(file.replaceAll("\\", "/"), root)).href;
        const inside = target.startsWith(new URL(`${source}/`, root).href);
        // The About window shows the license texts from the top of the repository.
        const legal = /\/(LICENSE|NOTICE)\?raw$/.test(target);
        expect(inside || legal || target.includes("/contracts/"), `${file} imports ${id}`).toBe(
          true,
        );
      }
      expect(isBuiltin(id), `${file} imports ${id}`).toBe(false);
      if (layer === "packages/model") expect(id.startsWith(".")).toBe(true);
    }
  }
});
