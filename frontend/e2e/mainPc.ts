import { type ChildProcess, spawn } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";
import { request } from "@playwright/test";
import { standbyUrl } from "./servers.ts";

const repository = fileURLToPath(new URL("../..", import.meta.url));
const python = `${repository}.venv/${process.platform === "win32" ? "Scripts/python.exe" : "bin/python"}`;
const clean = Object.fromEntries(
  Object.entries(process.env).filter(([key]) => !key.startsWith("UPTIME_HMI_")),
);

/** A server and the client app of one PC, which a test can switch off one by one. */
export class Line {
  private readonly folder = mkdtempSync(join(tmpdir(), "uptimehmi-standby-"));
  private server?: ChildProcess;
  private client?: ChildProcess;

  async startServer() {
    const program =
      "import station.cli as cli; cli.sync_shared = lambda: None; raise SystemExit(cli.projects())";
    this.server = this.run(["-c", program], {
      UPTIME_HMI_PROJECTS_PORT: new URL(standbyUrl).port,
      UPTIME_HMI_DEMO_PROJECT: "0",
      UPTIME_HMI_USAGE_PING: "0",
    });
    const api = await request.newContext({ baseURL: standbyUrl });
    for (let tries = 0; ; tries++) {
      const answer = await api.get("/api/me").catch(() => null);
      if (answer?.ok()) break;
      if (tries > 100) throw new Error("The server did not start");
      await new Promise((done) => setTimeout(done, 200));
    }
    await api.dispose();
  }

  /** Returns what the client app adds to the address of its window. */
  async startClient(): Promise<string> {
    this.client = this.run(["-m", "tests.station.client_pc", join(this.folder, "pc"), standbyUrl]);
    const lines = createInterface({ input: this.client.stdout! });
    for await (const line of lines) {
      const { port, token } = JSON.parse(line) as { port: number; token: string };
      return `logger=${port}.${token}`;
    }
    throw new Error("The client app did not start");
  }

  /** The way a PC loses power: nothing is closed properly. */
  killServer = () => this.end(this.server);

  async close() {
    await Promise.all([this.end(this.server), this.end(this.client)]);
    rmSync(this.folder, { recursive: true, force: true, maxRetries: 20, retryDelay: 250 });
  }

  private run(args: string[], env: Record<string, string> = {}) {
    return spawn(python, args, {
      cwd: this.folder,
      env: { ...clean, ...env, PYTHONPATH: `${repository}backend`, PYTHONUNBUFFERED: "1" },
      stdio: ["pipe", "pipe", "ignore"],
    });
  }

  private async end(process: ChildProcess | undefined) {
    if (!process || process.exitCode !== null || process.signalCode !== null) return;
    const gone = new Promise((done) => process.once("exit", done));
    process.kill("SIGKILL");
    await gone;
  }
}
