# Packaging

UptimeHMI is packaged for Windows as a single standalone native executable (`dist_nuitka\UptimeHMI.exe`) using Nuitka (`deploy/desktop/build.cmd` and `deploy/desktop/entry.py`). Source runs and Docker images do not need that release build.

Windows is the only supported system for now. macOS and Linux packages are on the [roadmap](../ROADMAP.md).

## Contents

- [Run from source](#run-from-source)
- [Docker](#docker)
- [Prerequisites](#prerequisites)
- [Windows long-path workaround](#windows-long-path-workaround)
- [Building the release executable](#building-the-release-executable)
- [What gets bundled](#what-gets-bundled)
- [Runtime folders](#runtime-folders)
- [Release checklist](#release-checklist)
- [Related](#related)

## Run from source

Python 3.14, `uv`, and Node.js 24.12 or later. From the repository root:

```powershell
uv sync
pnpm --dir frontend install
pnpm --dir frontend build
uv run --no-sync uptimehmi-projects
```

Open `http://127.0.0.1:4188/projects`. A standalone station is `uv run --no-sync uptimehmi-station` on port 4178. These source runs do not produce a release binary.

## Docker

> **Note**
> The image is a Linux container. It is for trying things out and not supported for a plant until Linux support is there.

`deploy/docker/Dockerfile` builds the React client and runs the projects server. SQLite is the default store. TimescaleDB starts only with the `timescale` profile.

UptimeHMI refuses `0.0.0.0` and requires accounts plus TLS on any address other than `127.0.0.1`. The container entry picks the container IPv4, writes a local certificate under `data/tls` when none is mounted, and then starts the projects server. The auto-generated certificate lists the container IP, `127.0.0.1`, and `localhost`. Set `UPTIME_HMI_ACCOUNTS` first.

```bash
export UPTIME_HMI_ACCOUNTS='{"admin":{"role":"admin","password":"<at least 14 characters>"}}'
docker compose -f deploy/docker/projects.compose.yml up --build
```

Open `https://127.0.0.1:4188/projects` and accept the local certificate, or mount your own `UPTIME_HMI_CERT` and `UPTIME_HMI_KEY`.

Optional TimescaleDB:

```bash
export UPTIME_HMI_TIMESCALE_PASSWORD='<password>'
export UPTIME_HMI_TIMESCALE_DSN='postgresql://uptime_hmi:<password>@timescale:5432/uptime_hmi'
docker compose -f deploy/docker/projects.compose.yml --profile timescale up --build
```

The image installs the optional Timescale driver (`uv sync --extra timescale`). Without a reachable Timescale server, the station stays on SQLite.

The runtime image has no Node.js. Custom widgets in Docker must be `.js`. A `.ts` or `.tsx` widget is rejected with a clear error.

## Prerequisites

- Windows with Python 3.14 in `.venv` (or override via `$env:UPTIME_HMI_RELEASE_PY`).
- Node.js `>=24.12`, pnpm 9 and the frontend dependencies installed (`pnpm --dir frontend install`) to build the React UI (`frontend/apps/hmi/dist/`).
- `uv` (or `pip`) to install Nuitka and its helpers (`nuitka`, `ordered-set`, `zstandard`). Run `uv sync` first: it installs `pywebview` for the start window, and it removes packages that are not in the lock file, Nuitka included.
- Microsoft Edge WebView2 Runtime on the target PC (part of Windows 11 and current Windows 10).
- MinGW64 cached by Nuitka. Nuitka refuses `--mingw64` on Python 3.13+ unless `--experimental=force-mingw64` is also passed, which the build script does. Remove that flag if a future Nuitka version drops the check.

## Windows long-path workaround

Nuitka's C compilation and `uv` cache paths can exceed the Windows 260-character path limit under default user temp directories. Point `TEMP`, `TMP`, and the `uv` cache to a short path such as `C:\t` before installing Nuitka:

```powershell
$env:TEMP='C:\t'; $env:TMP='C:\t'; uv sync; uv pip install --cache-dir C:\t\uv nuitka==4.4.4 ordered-set zstandard
```

(Alternatively: `.\.venv\Scripts\python.exe -m pip install nuitka ordered-set zstandard`.)

## Building the release executable

Run the build script from the repository root in PowerShell:

```powershell
.\deploy\desktop\build.cmd
```

The script compiles one file at a time (`--low-memory`), so you can build on a PC with little free memory. The release workflow compiles four at a time, which is faster and needs about 16 GB:

```powershell
$env:UPTIME_HMI_BUILD_JOBS = "4"
.\deploy\desktop\build.cmd
```

To use a specific Python interpreter:

```powershell
$env:UPTIME_HMI_RELEASE_PY = "C:\path\to\.venv\Scripts\python.exe"
.\deploy\desktop\build.cmd
```

The script executes three steps:

1. **React UI**: Runs `pnpm --dir frontend build` (typecheck, then `vite build`) to produce `frontend/apps/hmi/dist/`.
2. **Nuitka compile**: Compiles `deploy\desktop\entry.py` with `--onefile --low-memory --mingw64 --experimental=force-mingw64 --windows-console-mode=disable --user-plugin=deploy\desktop\nuitka_plugin.py --remove-output` and the icon `backend\station\client\uptime_hmi.ico` into `dist_nuitka\UptimeHMI.exe` (the first run can take an hour or more, later runs reuse compiled parts).
   The plugin `deploy\desktop\nuitka_plugin.py` keeps the huge generated modules of `asyncua` as Python bytecode, because the C compiler needs more than 7 GB of memory for one of them. If the build stops with `cc1.exe: out of memory`, look at the file name in the message: close other programs, clear `UPTIME_HMI_BUILD_JOBS` if you set it and try again, or add that module to the plugin if it is generated code too.
3. **Verify**: Confirms `dist_nuitka\UptimeHMI.exe` exists and puts the license texts next to it.

> **Note**
> `deploy/desktop/entry.py` installs a `_NullStream` for `sys.stdout`/`sys.stderr` when running as a windowed executable, invokes `station.client.launcher:main`, and displays any startup exception in a Windows message box.

## What gets bundled

- **Python packages**: `station`, `simulators`, `uvicorn`, `fastapi`, `starlette`, `anyio`, `httpx`, `httptools`, `websockets`, `asyncua`.
- **Start window**: `pywebview` with only its Windows backends (`winforms`, `edgechromium`) and the `pythonnet` and `clr_loader` data it needs. `--include-package-data=station` adds the page's files in `client/start_page/` and `uptime_hmi.ico`.
- **Frontend assets**: The built `frontend/apps/hmi/dist/` directory is bundled via `--include-data-dir=frontend\apps\hmi\dist=dist` and resolved at runtime by `station.paths.built_ui()` (`__compiled__`, with a `_MEIPASS` fallback).
- **License texts**: `LICENSE` and `NOTICE` are packed into the exe and shown in the app under **About UptimeHMI**. The script also copies them next to the exe as `LICENSE.txt` and `NOTICE.txt`. Pass both on together with the exe.
- **Layout and widget catalogs**: `layout.json` and `widget-cards.json` are copied from `contracts/` into `station/contracts/` and packed with `--include-package-data=station` and `--include-data-files`. The packaged exe has no Node.js, so custom widgets must be `.js`.
- **Modes of one executable**: Because a packaged binary has no `python -m`, the other parts run as another copy of the executable with a flag: the start window runs `--server`, `--opc-demo heating` and `--modbus-demo`, and `projects.Manager._spawn()` runs `--worker ...` for per-project stations.

The logo artwork is in `assets/brand`. A script makes the Windows icon, the splash and the app's copies in `frontend/apps/hmi/src/brand` from it. After changing the artwork, run `uv run --no-sync --with pillow python deploy/desktop/logo.py`.

## Runtime folders

When running `UptimeHMI.exe`, `desktop.home()` stores all mutable data outside the executable directory:

- Default: `%LOCALAPPDATA%\UptimeHmi\`
- Override: set `UPTIME_HMI_HOME` to a custom directory.

Inside that base folder, the packaged app creates `logs/`, `server/` (`server.json`, `tls/`), `client/` (`client.json`, `server-authority.cer`, `window/`), and `data/projects/`.

## Release checklist

1. Run all checks before building:
   - `npx tsc --noEmit`
   - `pnpm --dir frontend lint`
   - `pnpm --dir frontend test`
   - `uv run --no-sync ruff check backend`
   - `uv run --no-sync pytest -q backend`
2. Build `dist_nuitka\UptimeHMI.exe` with `.\deploy\desktop\build.cmd`.
3. Start `UptimeHMI.exe` without a flag: the start window opens with the icon, and each part turns **Running** and writes its `logs\<part>.log`. Closing the window asks first and then stops them all.
4. Test **Server** on a dev PC: complete first-run setup, check that the browser opens, verify HTTPS, create/start a project, and confirm worker spawning (`--worker`).
5. Test **Client** (or `UptimeHMI.exe --client`): verify LAN discovery, CA fingerprint pairing, screens in the browser, the app window and the full screen, data logging, and sequence host connection.
6. Start **Heating plant**, add `opc.tcp://127.0.0.1:4848/uptimehmi` to a project and confirm live values.
7. Start **Modbus tank**, select **use the simulated tank** on **PLC connection** and confirm live values.
8. Allow the address of a real or `--secure` PLC, trust its certificate and download the server's; check that both work from the client too.
9. Verify clean shutdown (no lingering worker processes or locked `owner.sqlite`).
10. Publish `LICENSE`, `NOTICE` and the license texts of the bundled libraries with the executable, and link the exact source version it was built from. The AGPL and the LGPL of `asyncua` require this; see [NOTICE](../../NOTICE).

## Related

- [Configuration](configuration.md)
- [Architecture](architecture.md)
- [Development](development.md)
- [Administration guide](../guide/administration.md)
- [Documentation home](../README.md)
