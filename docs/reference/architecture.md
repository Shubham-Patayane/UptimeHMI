# Architecture

UptimeHMI is a local-first, browser-based industrial HMI composed of a Python 3.14 FastAPI backend (`backend/station/`) and a React/Vite/TypeScript frontend (`frontend/`), sharing a mirrored project and protocol schema (`frontend/packages/model/src/*.ts` and the matching modules under `backend/station/`). It runs either as a standalone single-station server (`uptimehmi-station`) or as a multi-project supervisor (`uptimehmi-projects` / `uptimehmi-app`) that isolates each project station in its own loopback worker process.

## Contents

- [Components and processes](#components-and-processes)
- [Backend modules](#backend-modules)
- [Data flow](#data-flow)
- [Storage layout](#storage-layout)
- [Threading and async model](#threading-and-async-model)
- [Related](#related)

## Components and processes

| Component | Entry point / module | Role |
|---|---|---|
| Launcher | `uptimehmi-app` (`station.client.launcher`) | Desktop app for packaged and source runs, with one start window (pywebview). Sets up and starts the server and the simulated PLCs, runs the client part itself (`session.py`), manages TLS CA pairing and LAN UDP discovery, and opens the screens in the browser, an app window or full screen. |
| Projects server | `uptimehmi-projects` (`station.server.projects`) | Public-facing FastAPI supervisor. Owns authentication/sessions, user accounts, project lifecycle, data-logging grants/sync archive, and sequence-host registry. Forwards `/projects/{id}/api/*` to per-project workers. |
| Project worker | `python -m station.server.worker` (or `UptimeHMI.exe --worker`) | Per-project FastAPI process bound to `127.0.0.1:<ephemeral>`. Runs one `Runtime` (`Station`, `Journal`, `OpcLink`, `Runner`, `ScriptEngine`, `Notifier`, `Sampler`, `Reports`). Authenticated by `x-uptimehmi-worker` secret; exits automatically when `stdin` closes. |
| Standalone station | `uptimehmi-station` (`station.cli:station`) | Single-process FastAPI server running one `Runtime` directly without the projects supervisor. |
| Hub monitor | `uptimehmi-hub` (`station.sync.hub`) | Read-only HTTPS archive server (`data/hub.sqlite`) that accepts sample batches from stations with `SyncSender` enabled, stores values and optional quality, and serves an overview page and history API. |
| Demo PLC simulator | `uptimehmi-opc-demo` (`simulators.cli:opc_demo`) | Loopback OPC UA server simulating the `heating` plant (port `4848`), with optional `SignAndEncrypt` / `Basic256Sha256` security. |
| Multi-PLC farm | `uptimehmi-opc-farm` (`simulators.cli:opc_farm`) | Several loopback anonymous OPC UA PLCs for multi-endpoint projects and the local load check. |
| Modbus TCP | `station.opc.modbus`, `station.opc.modbus_link` | Second driver, beside or instead of OPC UA. `modbus.py` holds the settings and register formats, `modbus_connection.py` the connection to one address, `modbus_device.py` one device and `modbus_link.py` all devices of a project. Standard-library client with one open connection per address that reads neighbouring addresses together. `uptimehmi-modbus-demo` (`simulators.cli:modbus_demo`) is the simulated tank. S7 and MQTT are named slots only. |
| Client data logger | `station.client.logger` | Runs inside the client launcher. Polls `/api/datalog/{project}/samples` with a Bearer grant, or reads the PLC over its own OPC UA session (`PlcLink`, with the source from `/api/datalog/{project}/source` cached on disk). Writes local CSV/SQLite files and optionally uploads chunks to `/api/datalog/{project}/upload`, continuously or on the plan from `/api/datalog/{project}/plan`. Exposes a loopback HTTP API to the panel using a per-launch token passed in the URL fragment. |
| Server data logger | `station.datalog.server_logging` | Runs inside the projects server for projects with server logging on. Reuses the client's `ProjectLogger`, reading samples from the project worker over loopback (`WorkerLink`). `station.datalog.cover` uses the same logger to fill in for a client PC that stopped. |
| Sequence host | `station.sequences.host` | Runs inside the client launcher on its own asyncio thread. Caches assigned projects' programs and OPC UA mappings, maintains its own OPC UA session, executes sequences at the 0.5 s tick even offline, and uploads journal entries to `/api/sequence-host/{project}/journal`. |
| Main PC's stations | `station.client.local` | Beside the sequence host. Starts a project worker (`--client-side`) per assigned project from a copy of the project, serves its screens on loopback while the server is off, exchanges acknowledgements with the server and sends it the samples and alarms it missed. |

```mermaid
flowchart LR
  Browser["Operator Panel (Browser / Edge App)"]
  Launcher["Client Launcher (Logger + SequenceHost)"]
  Supervisor["Projects Server (uptimehmi-projects)"]
  Worker["Project Worker (station.server.worker)"]
  PLC["OPC UA PLC / Demo Server"]
  DB["station.sqlite (WAL)"]
  Hub["Hub Monitor (uptimehmi-hub)"]

  Browser -->|"HTTPS REST + SSE + WebSocket"| Supervisor
  Browser -.->|"Loopback HTTP + token"| Launcher
  Launcher -->|"HTTPS Bearer grant / machine token"| Supervisor
  Launcher -.->|"Direct OPC UA (when sequence host)"| PLC
  Supervisor -->|"Loopback HTTP + worker secret"| Worker
  Worker <-->|"OPC UA session"| PLC
  Worker <--> DB
  Worker -.->|"HTTPS sample batches (optional)"| Hub
```

## Backend modules

`backend/station/` is split by station job. Imports use the package path.

| Package / module | Role |
|---|---|
| `server/`, `runtime/`, `cli.py` | HTTP layer: Guard, sessions, station routes, projects supervisor, process entry points. |
| `opc/` | OPC UA link: its life cycle and values (`link.py`), opening a secure session (`session.py`), watching tags (`subscribe.py`, `watch.py`), reported status (`link_status.py`), its certificate and PLC sign-ins (`identity.py`), which certificate belongs to which PLC (`plc_certificates.py`), mapping, drivers, Modbus, datasource plugins. `from station.opc import OpcLink` still works. |
| `historian/` | Sample stores: SQLite, optional TimescaleDB and InfluxDB, downsample and retention. |
| `alarms/` | Alarm rules and shelves (`rules.py`) and SMTP/webhook notifications (`notify.py`). |
| `storage/` | Station database. `journal.py` owns the connection and its transactions; `samples.py`, `alarm_log.py`, `audit.py` (with `sidecar.py`) and `outbox.py` each keep one part of it. |
| `widgets/` | Card catalog, `layout.json` contract, split layout parsers, bindings, SVG sanitiser, widget compile and the project widget SDK. Public imports stay `station.widgets.screens.parse_layout`. |
| `reports/` | Report parse, query/stats, HTML/CSV render, scheduled writer and HTTP. Public imports stay `station.reports`. |
| `datalog/` | Logging config rules, file writers and projects-server HTTP. Public imports stay `station.datalog`. |
| `sync/` | Hub archive and sample sender. |
| `runtime/` | A running project (`station.py`): live values and quality (`tag_values.py`), panel commands (`commands.py`), manual and preset PLC writes (`plc_writes.py`), the sequence it runs (`sequence_run.py`), scripts (`scripts.py`) and the built-in simulator (`skid.py`); also historian sampling (`sampler.py`) and the project's HTTP app (`app.py`). |
| `sequences/` | Step runner (`runner.py`), client-PC host (`host.py`, with one project in `hosted.py`, sign-in checks in `host_auth.py` and the server connection in `host_sync.py`), the projects server's side (`assignments.py` moves a project between hosts, `registry.py` stores who hosts what, `host_routes.py` holds the endpoints and `host_reports.py` checks what client PCs send), one side's claim on the PLC (`control.py`) and the server standing in for a client PC (`takeover.py`). |
| `core/`, `automation/` | Tags, expressions and the project document; calculated tags and event scripts. |
| `client/` | Desktop launcher, start window, pairing, the client data logger (`logger/`) and the projects a main PC runs by itself (`local/`: the copy, its worker, its screens and who may use them). |

The simulated PLCs are a package of their own, `backend/simulators/`, beside `station`. It holds one file per PLC in `plcs/`, what they share in `opcua/` and `modbus/`, and the list of them in `catalog.py`. It never imports `station`; `station` imports it in three places only, for the start window, the launcher's flags and the settings of the Modbus tank. [How to add one](../../backend/simulators/README.md#add-a-simulated-plc) is in its README.

The React panel uses `frontend/apps/hmi/src/shell/` for login, rail, routing and view mounting, plus shared session, live-tag and current-project state. `App.tsx` chooses between the sign-in, the pages of the server (`shell/server/`) and one open project; the hooks beside the shell components (`useRoute.ts`, `useSession.ts`, `useLiveTags.ts`) keep that state, and `viewScope.ts` works out what each page shows and what the user may do. Operator screens live in `frontend/packages/screens/src/`, drawn widgets in `frontend/packages/screens/src/widgets/drawn/`, and the designer in `frontend/apps/hmi/src/features/designer/`. In the designer, `Designer.tsx` holds the draft and the selection, `canvas/`, `tree/` and `inspector/` hold the three panes (one small component per part, such as `inspector/PipeFields.tsx` for the fields of a pipe), and `widgetEdits.ts` and `pageEdits.ts` hold what each action changes in the layout. Station tools live in `frontend/apps/hmi/src/features/station/`; the system map, control room, users and sign-in log live in `frontend/apps/hmi/src/features/projects/` (the control room's rows in `board/`), tags shared between projects in `features/shared/`, and moving the window between the server and the main PC in `features/standby/`. Shared contracts stay in `frontend/packages/model/src/`. Hash URLs such as `/projects/{id}/#designer` stay valid. Layout limits and enums live in `contracts/layout.json`; TypeScript reads generated literals from that file, and Python loads the same JSON.

## Data flow

1. **Acquisition**: `OpcDriver` wraps `OpcLink`. The link watches mapped OPC UA nodes by subscription (100 ms publishing on tags a panel or alarm currently needs, and on every mapped tag while a data logger asks for 2–10 Hz; 1000 ms on the rest, which still serves the 1 Hz historian; queue size 1; an absolute `DataChangeFilter` deadband on mappings that set `deadband`) and keeps the latest value, StatusCode and source timestamp per tag. A notification becomes a live reading at once. Every 1000 ms (or faster when `Sampler` requests 2–10 Hz for active data logging) it still heartbeats the session and reads items the server would not monitor. One project may open one session per listed PLC. A mapping whose filter is refused is monitored without it; a mapping the server will not monitor, or that later loses its monitored item, is read on each refresh and retried with backoff (1 s doubling to 30 s). If the server refuses the subscription, every mapping is polled instead. A subscription silent for longer than `max(STALE_AFTER, 3 × keep-alive)` is treated as a lost session and reconnected. `SimulatedSkid` advances the built-in water-transfer simulator every 0.5 s tick and stamps each reading.
2. **Station values**: `Station.values` merges simulator values, valid online OPC UA readings (excluding faulted tags), and derived `virtualTags` evaluated in topological order (`evaluate_virtual`). `Station.quality` carries the matching StatusCode, source timestamp, `good` and `stale` flags.
3. **Persistence and alarms**: Every second tick (1 Hz), `Journal.sample()` copies the values and quality, holds a few snapshots, and flushes every four samples through the historian (SQLite by default; optional TimescaleDB when `UPTIME_HMI_TIMESCALE_DSN` is set and reachable; optional InfluxDB when `UPTIME_HMI_INFLUX_URL` is set and reachable). Queries flush first. Hub sync still queues each sample in `outbox`. Alarm rules with on/off delays and shelves run on every sample, and `Notifier.alarm()` fires for committed raise/clear transitions.
4. **Live streaming**: `Runtime.broadcast()` pushes Server-Sent Events (`GET /api/stream`, `text/event-stream`) every 0.5 s. `GET /api/live` is a WebSocket that sends the same scoped values, quality and timestamps every 0.1 s. Both carry `config` (on revision change), `events` (alarms, entries, shelves on change), `sample` (latest 1 Hz sample), and `feed` (values, quality, OPC status, client count, sequence run state, `plcLock`). A panel that declares its tags through `POST /api/stream/scope` gets only those values and quality marks, as a delta of the ones that changed since its last frame; the frontend declares the tags of the visible view (`viewTags()`). A page with a custom widget stays scoped: declared plugin `tags`, or tags inferred from the widget config when the plugin omitted the list. A plugin that omitted `tags` still receives a separate 1 Hz value snapshot so it can keep reading other tags. Slow panels exceeding `PANEL_BACKLOG` (256 KiB) are disconnected rather than buffered unboundedly.
5. **Write-back and audit**: Operator writes, loading presets, alarm acknowledgements/shelves, sequence starts/stops, and project publishes go through `POST /api/command`. Every PLC write is checked against role (including optional per-tag `writeRoles`), sequence state, `plcLock`, `writable` flag, OPC online state, type/range, and optimistic concurrency (`expected`), executed asynchronously via `asyncio.shield()`, and recorded in `entries`.

```mermaid
sequenceDiagram
  participant P as Panel (Browser)
  participant S as Projects Server
  participant W as Worker (Runtime/Station)
  participant O as OPC UA PLC
  participant J as station.sqlite

  P->>S: POST /projects/{id}/api/command (write)
  S->>W: Forward with x-uptimehmi-worker + x-uptimehmi-user
  W->>W: Check role, sequence, plcLock, writable, range, expected
  W->>O: asyncua write (3s timeout, shielded)
  O-->>W: Status + readback
  W->>J: INSERT INTO entries (audit log)
  W-->>S: 200 OK (null)
  S-->>P: 200 OK (null)
  W-->>P: SSE feed + events update
```

## Storage layout

Source checkouts store runtime data under `./data` (and `./server`, `./client` when using `uptimehmi-app`). Packaged builds default to `%LOCALAPPDATA%\UptimeHmi` unless `UPTIME_HMI_HOME` is set.

```text
<base>/
  logs/                                 # Output of each part started from the start window
  server/
    server.json                         # Host, port, and named accounts map
    tls/                                # authority.pem, authority.key, server.pem, server.key
  client/
    client.json                         # Last server, machine ID, kiosk flag, pinned CA fingerprints
    server-authority.cer                # Exported CA cert for Windows trust store
    window/                             # Dedicated Edge user-data-dir profile
  simulated-plcs.json                   # Who may connect to the start window's simulated PLCs
  data/
    sign-ins/                           # Sign-in log, a new file every 5 MB
    usage-ping.json                     # Usage ping: on or off, random ID, minutes not sent yet
    accounts.json                       # Users created on the page of a server started without the launcher
    station.sqlite                      # Standalone station DB (or data/stations/<id>/station.sqlite)
    hub.sqlite                          # Hub monitor DB (uptimehmi-hub)
    opc-demo-heating/                   # Demo PLC certs and trusted store
    projects/
      owner.sqlite                      # Exclusive SQLite lock held by projects supervisor
      .plc-addresses.json               # PLC addresses allowed on the page, per project
      .project-folders.json             # Version-control folder of each project that has one
      .recovery.json                    # Projects that run, and whether each was connected to its PLC
      .uptime.json                      # How each project ran in the last 24 hours (server/uptime_log.py)
      .datalog/clients.json             # What each client PC should be logging
      .datalog/grants.json              # SHA-256 hashes of issued data-logging grants
      .datalog/sync.json                # Per-project client sync plan and last Sync now request
      .datalog/server.json              # Per-project server logging settings
      .sequences/
        hosts.json                      # Paired sequence-host PCs and project assignments
        runs.json                       # The last run each project started, so it can be continued
        grants.json                     # SHA-256 hashes of sequence run grants
      <project-id>/
        station.sqlite                  # Per-project station database (WAL, synchronous=FULL)
        opc-client/                     # Station OPC UA client cert, key, and trusted server certs
        reports/                        # Scheduled HTML and CSV report files
        widgets/<plugin-id>/            # Custom widget plugins (manifest.json + entry .js)
        datalog/<client-id>/            # Synced client data logs (CSV, SQLite, state.json)
        datalog-server/                 # Server logging files (CSV, SQLite)
        datalog-cover/<client-id>/      # Logged by the server while that client was gone
```

### `station.sqlite` tables

`Journal` opens `station.sqlite` with `PRAGMA journal_mode = WAL` and `PRAGMA synchronous = FULL`, and prunes `samples` and cleared `alarms` older than `UPTIME_HMI_RETENTION_DAYS` (7 by default) once per hour through the historian. SQLite is always written. When `UPTIME_HMI_TIMESCALE_DSN` or `UPTIME_HMI_INFLUX_URL` is set, samples are also written to that store if it is reachable; otherwise the station stays on SQLite and `GET /api/sync` reports the historian status. `entries` is never pruned: each row stores `hash = SHA-256(prev_hash || canonical JSON of {seq, at, actor, action, detail})`, chained from 32 zero bytes, and `BEFORE UPDATE`/`BEFORE DELETE` triggers abort any change. The latest hash and entry count are stored in `audit_head` in the same transaction, and for a file database also in a sidecar `station.sqlite.audit-head`. Opening an older database rebuilds `entries` once, backfilling the chain in insertion order, and records the current tail as the head. `verify_chain()` (`GET /api/audit/verify`) reports the first `seq` whose link or hash does not match, including entries removed from the end.

| Table | Purpose |
|---|---|
| `samples (at, payload, quality)` | 1 Hz JSON snapshots of station tag values and per-tag quality, indexed on `at`. |
| `entries (seq, at, actor, action, detail, prev_hash, hash)` | Append-only, hash-chained audit trail of logins, writes, alarm actions, publishes, scripts, and sequence runs, indexed on `at`. |
| `audit_head (seq, hash, entries)` | Latest audit hash and entry count, written with each append so a truncated tail is detectable. |
| `settings (key, payload)` | Key-value JSON store: `project` (current project document), `notify` (notification config), `syncId`, `lastAckAt`, `hostJournal:<source>`. |
| `alarms (id, label, raisedAt, clearedAt, ackBy, ackAt, ruleId, tag, severity, clearReason)` | Active and historical alarm occurrences, with a unique partial index on `ruleId WHERE clearedAt IS NULL`. |
| `shelves (ruleId, label, byName, at, until, reason)` | Active alarm shelves; expired shelves are cleared automatically during sampling. |
| `outbox (id, at, payload, quality)` | Created only when `sync_id` is configured; holds unconfirmed sample batches, including quality, until acknowledged by the hub. |

## Threading and async model

- **Main asyncio loop (station/worker)**: Runs the Uvicorn ASGI server and `Runtime._heartbeat()`, which wakes every `TICK_SECONDS = 0.5` s to call `Station.tick()` and `Runtime.broadcast()`.
- **OPC UA client (`OpcLink`)**: Runs its subscription (or polling) and write tasks on the event loop; `Station.command()` returns a coroutine for PLC writes so `Runtime` awaits it with `asyncio.shield()` without blocking the tick loop.
- **Event scripts (`ScriptEngine`)**: Evaluates triggers on each tick and executes action sequences as background asyncio tasks.
- **Scheduled reports (`Reports`)**: Runs an asyncio loop checking due schedules (up to 30 s sleep). Tag statistics are read through the historian (`window`); alarms and activity still come from SQLite. File writes run in worker threads via `asyncio.to_thread()` using a separate read-only SQLite connection (`?mode=ro`) for the journal tables.
- **Notifications (`Notifier`)**: Dispatches SMTP email and HTTP webhooks on a dedicated background worker thread (`threading.Thread`), queuing outcomes back to be logged on the station thread during `Station.tick()` (`notifier.drain()`).
- **Hub sync (`SyncSender`)**: Runs an asyncio background task that drains `outbox` batches over HTTPS to `uptimehmi-hub`.
- **Worker orphan watcher**: Each `station.server.worker` spawns a daemon thread reading `sys.stdin`; when the supervisor exits and closes the pipe, the worker shuts down cleanly.
- **Projects supervisor (`Manager`)**: Spawns each worker with `asyncio.create_subprocess_exec`, monitors it in a `_watch` task (polling `/internal/status` every 1 s), and restarts unexpected exits up to `_CRASH_LIMIT = 3` within `_CRASH_WINDOW_MS = 5 * 60_000` ms. `UptimeLog` notes the state of every project every 2 s and keeps the last 24 hours for the Control room. `recover()` starts the projects listed in `.recovery.json` when the server starts, and a restarted worker reopens the PLC connection it had.
- **Stand-in logging (`station.datalog.cover.LogCover`)**: One thread that starts a `ProjectLogger` for each client PC that should log and does not, and stops it when the PC logs again.

## Related

- [Configuration](configuration.md)
- [API reference](api.md)
- [Project schema](project-schema.md)
- [Security](security.md)
- [Administration guide](../guide/administration.md)
- [Documentation home](../README.md)
