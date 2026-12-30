/** pnpm new:widget <id> - copies the starter into widget-packs/<id>. */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const id = process.argv.slice(2).find((argument) => argument !== "--") ?? "";
if (!/^[a-z0-9][a-z0-9_-]{0,63}$/.test(id)) {
  console.error("Give the widget a lower-case id, for example: pnpm new:widget acme-mixer");
  process.exit(1);
}
const packs = new URL("../widget-packs/", import.meta.url);
const folder = new URL(`${id}/`, packs);
if (existsSync(folder)) {
  console.error(`widget-packs/${id} already exists.`);
  process.exit(1);
}
const words = id.replaceAll(/[-_]+/g, " ");
const title = words[0].toUpperCase() + words.slice(1);
const source = readFileSync(new URL("_template/index.tsx", packs), "utf8")
  .replace('"my-widget"', () => JSON.stringify(id))
  .replace('"My widget"', () => JSON.stringify(title));
mkdirSync(folder);
writeFileSync(new URL("index.tsx", folder), source);
console.log(`Created ${fileURLToPath(new URL("index.tsx", folder))}`);
console.log("It is under Add widget > Custom while `pnpm dev` runs, and in the next build.");
