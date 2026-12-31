// Starts one server for the browser tests: node e2e/serve.mjs projects|accounts|fresh|plc|modbus
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, rmSync } from "node:fs";
import { fileURLToPath } from "node:url";

const repository = fileURLToPath(new URL("../..", import.meta.url));
const account = (name, role) => [name, { role, password: `${name}-e2e-password` }];
const servers = {
  projects: {
    program: "uptimehmi-projects",
    env: { UPTIME_HMI_PROJECTS_PORT: "4398", UPTIME_HMI_DEMO_PROJECT: "0" },
  },
  accounts: {
    program: "uptimehmi-projects",
    env: {
      UPTIME_HMI_PROJECTS_PORT: "4399",
      UPTIME_HMI_DEMO_PROJECT: "0",
      UPTIME_HMI_ACCOUNTS: JSON.stringify(
        Object.fromEntries([
          account("admin", "admin"),
          account("operator", "operator"),
          account("viewer", "viewer"),
        ]),
      ),
    },
  },
  // Started like a new installation, so it has the demo project.
  fresh: { program: "uptimehmi-projects", env: { UPTIME_HMI_PROJECTS_PORT: "4397" } },
  plc: { program: "uptimehmi-opc-demo", env: {} },
  modbus: { program: "uptimehmi-modbus-demo", env: {} },
};

const name = process.argv[2];
const server = servers[name];
if (!server) throw new Error(`Choose one of: ${Object.keys(servers).join(", ")}`);
const windows = process.platform === "win32";
const program = `${repository}.venv/${windows ? "Scripts" : "bin"}/${server.program}${windows ? ".exe" : ""}`;
if (!existsSync(program)) throw new Error("Run `uv sync` in the repository first");

const folder = fileURLToPath(new URL(`.run/${name}`, import.meta.url));
rmSync(folder, { recursive: true, force: true });
mkdirSync(folder, { recursive: true });
// Settings of this PC's own station must not reach the test servers.
const clean = Object.entries(process.env).filter(([key]) => !key.startsWith("UPTIME_HMI_"));
const child = spawn(program, [], {
  cwd: folder,
  env: {
    ...Object.fromEntries(clean),
    UPTIME_HMI_USAGE_PING: "0",
    ...server.env,
    PYTHONUNBUFFERED: "1",
  },
  stdio: "inherit",
});
child.on("exit", (code) => process.exit(code ?? 1));
for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => child.kill(signal));
