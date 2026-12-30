import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

const workspace = fileURLToPath(new URL("../..", import.meta.url));
const repository = fileURLToPath(new URL("../../..", import.meta.url));

/** The release version, which the Python package and the release build use too. */
function releaseVersion() {
  const project = readFileSync(`${repository}/pyproject.toml`, "utf8");
  const version = /^version = "([^"]+)"/m.exec(project)?.[1];
  if (!version) throw new Error("pyproject.toml has no version");
  return version;
}

/** Keeps the TypeScript literals in step with contracts/*.json, which Python also reads. */
function syncContracts() {
  const result = spawnSync(process.execPath, ["scripts/sync-contracts.mjs"], {
    cwd: workspace,
    stdio: "inherit",
  });
  if (result.status) throw new Error("Could not write the TypeScript contract literals");
}

export default defineConfig({
  publicDir: false,
  define: { __APP_VERSION__: JSON.stringify(releaseVersion()) },
  plugins: [
    react(),
    {
      name: "uptimehmi-contracts",
      buildStart: syncContracts,
    },
    {
      // Vite only watches the app folder, so a new widget or theme would otherwise need a restart.
      name: "uptimehmi-extensions",
      configureServer(server) {
        server.watcher.add([`${workspace}/widget-packs`, `${workspace}/themes`]);
      },
    },
  ],
  build: { outDir: "dist", emptyOutDir: true },
  server: {
    host: "127.0.0.1",
    port: 5188,
    strictPort: true,
    fs: {
      allow: [
        workspace,
        `${repository}/contracts`,
        `${repository}/LICENSE`,
        `${repository}/NOTICE`,
      ],
      deny: [
        ".env",
        ".env.*",
        "**/*.{crt,pem,key,pfx,p12,sqlite,sqlite-*}",
        "**/.git/**",
        "**/data/**",
      ],
    },
    // The station compares the browser's Origin with Host, including the dev port.
    proxy: {
      "/api": { target: "http://127.0.0.1:4178", changeOrigin: false, ws: true },
    },
  },
});
