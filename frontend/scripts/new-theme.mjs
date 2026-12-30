/** pnpm new:theme <id> - copies the starter colours into themes/<id>.json. */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const id = process.argv.slice(2).find((argument) => argument !== "--") ?? "";
const taken = ["light", "dark", "slate", "contrast"].includes(id);
if (!/^[a-z][a-z0-9-]{0,31}$/.test(id) || taken) {
  console.error(
    taken ? `"${id}" is a built-in theme.` : "Give a lower-case id: pnpm new:theme night-shift",
  );
  process.exit(1);
}
const file = new URL(`../themes/${id}.json`, import.meta.url);
if (existsSync(file)) {
  console.error(`themes/${id}.json already exists.`);
  process.exit(1);
}
const words = id.replaceAll("-", " ");
const starter = JSON.parse(
  readFileSync(new URL("../themes/_template.json", import.meta.url), "utf8"),
);
const theme = { ...starter, name: words[0].toUpperCase() + words.slice(1) };
writeFileSync(file, JSON.stringify(theme, null, 2) + "\n");
console.log(`Created ${fileURLToPath(file)}. Pick it from the Theme menu.`);
