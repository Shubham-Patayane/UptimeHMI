# UptimeHMI frontend

The browser app: operator screens, the screen designer, sequences, trends, alarms, reports, data logging, and the pages of the server (System map, Control room, Users & roles, Sign-in log).

## Start

You need Node.js 24.12 or later and pnpm 9 (`npm install -g pnpm@9.15.9`). Start a station from the repository root:

```powershell
uv run uptimehmi-station
```

Then, from `frontend/`:

```powershell
pnpm install
pnpm dev
```

Open `http://localhost:5188`. It reloads as you edit and uses the station on port 4178. `pnpm build` writes `apps/hmi/dist`, which every server serves by itself.

| Command                                                         | What it does                                                                           |
| --------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| `pnpm new:widget acme-mixer`                                    | Creates a widget to edit                                                               |
| `pnpm new:theme night-shift`                                    | Creates a theme to edit                                                                |
| `pnpm test`, `pnpm typecheck`, `pnpm lint`, `pnpm format:check` | Checks the code                                                                        |
| `pnpm sync`                                                     | Rewrites the TypeScript literals from `contracts/`. The other commands do this for you |

See [Add a widget or a theme](../docs/frontend/WIDGETS.md) and [Frontend architecture](../docs/frontend/ARCHITECTURE.md).
