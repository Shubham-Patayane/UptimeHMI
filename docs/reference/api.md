# API reference

UptimeHMI exposes a JSON REST API, a Server-Sent Events (SSE) realtime stream, and a WebSocket live feed. Under `uptimehmi-projects`, station endpoints are mounted at `/projects/{project_id}/api/...`; under `uptimehmi-station`, they are mounted directly at `/api/...`. All `POST` requests to station and projects servers must be same-origin with `Content-Type: application/json` (enforced by `Guard`).

## Contents

- [Authentication and sessions](#authentication-and-sessions)
- [Station endpoints](#station-endpoints)
- [Command payloads (`POST /api/command`)](#command-payloads-post-apicommand)
- [Live WebSocket (`GET /api/live`)](#live-websocket-get-apilive)
- [Realtime stream (`GET /api/stream`)](#realtime-stream-get-apistream)
- [Projects supervisor endpoints](#projects-supervisor-endpoints)
- [Data logging endpoints](#data-logging-endpoints)
- [Sequence host endpoints](#sequence-host-endpoints)
- [Hub monitor endpoints](#hub-monitor-endpoints)
- [Error responses](#error-responses)
- [Related](#related)

## Authentication and sessions

When `UPTIME_HMI_ACCOUNTS` is configured, sessions use an `HttpOnly; SameSite=Strict` cookie (`uptime_hmi` or `__Host-uptime_hmi` with TLS; `-projects` suffix on the projects server) valid for 8 hours (`SESSION_MS`). Failed logins enforce a 1.5 s global cooldown (`429`). When `UPTIME_HMI_ACCOUNTS` is unset, requests run as `{ "name": "Local engineer", "role": "engineer", "local": true }`.

| Method | Path | Auth | Request / Response |
|---|---|---|---|
| `POST` | `/api/login` | Public (only registered when accounts enabled) | Body: `{ "name": string, "password": string }`. Returns `User` and sets session cookie. `401` on bad credentials, `429` during cooldown. |
| `POST` | `/api/logout` | Any signed-in user | Clears session and cookie; returns `null`. |
| `GET` | `/api/me` | Any signed-in user | Returns `User`: `{ "name", "role", "local", "projects"? }`. |

## Station endpoints

Prefix with `/projects/{project_id}` when running under `uptimehmi-projects`.

| Method | Path | Min role | Request / Response |
|---|---|---|---|
| `GET` | `/api/stream` | Any | SSE stream (`text/event-stream`). See [Realtime stream](#realtime-stream-get-apistream). |
| `GET` | `/api/live` | Any | WebSocket live feed. Same scoped values, quality and timestamps as SSE, batched every 0.1 s. Send `{ "kind": "scope", "tags": string[] \| null }` to narrow it. |
| `POST` | `/api/stream/scope` | Any (stream owner) | Body: `{ "stream": string, "tags": string[] \| null }` (up to 1024 tag ids, 1–64 chars each). Narrows the stream's `feed` values to `tags`; `null` restores all. Returns `null`; `400` for an unknown stream or one owned by another user. |
| `GET` | `/api/audit/verify` | Admin (or local) | Checks the activity log's hash chain. Returns `{ "intact": boolean, "entries": number, "firstBroken": number \| null, "head": string \| null }`. |
| `POST` | `/api/command` | Operator (Engineer for `opc`/`save`) | Body: `Command` JSON, up to the 32 MB save cap so 32 pages of max SVG markup and image data can publish. Returns `null`. See [Command payloads](#command-payloads-post-apicommand). |
| `GET` | `/api/history?end=<ms>&span=<ms>&points=<n>` | Any | Returns `Sample` records covering `[end - span, end]`. Defaults: `span` one hour, `end` now. Windows longer than one hour are downsampled to `points` (240 by default). Each sample may include `quality`. |
| `GET` | `/api/snapshot` | Any | Returns the station at this moment: `{ "config", "feed", "alarms", "history" }`, as the live stream sends them, with the samples of the last minute. |
| `GET` | `/api/sync` | Any | Returns hub sync status `{ "stationId", "pending", "lastAckAt", ... }` and `historian` `{ "backend", "ok", "message" }`. |
| `GET` | `/api/opc/endpoints` | Engineer | Returns `string[]` of approved `opc.tcp://` endpoints. |
| `GET` | `/api/opc/browse?node=<nodeId>&endpoint=<url>` | Engineer | Returns `BrowsePage`: `{ "items": BrowseItem[], "truncated": boolean }`. `endpoint` picks one of the project's PLCs; omitted, the primary one. |
| `GET` | `/api/opc/variables?node=<nodeId>&endpoint=<url>` | Engineer | Searches the node and everything below it. Returns `FoundPage`: `{ "items": [{ "label", "path", "node", "type", "min"?, "max"?, "unit"? }], "skipped": number, "truncated": boolean }`. Up to 2000 variables and 20 seconds. `endpoint` as above. |
| `POST` | `/api/modbus/probe` | Engineer | Body: a `ModbusSource` with exactly one device. Connects once and reads its tags without saving anything. Returns `{ "values", "faults" }` by tag id; `400` with the reason if the device does not answer. |
| `GET` | `/api/modbus/demo` | Engineer | Returns the `ModbusSource` of the simulated tank. |
| `GET` | `/api/datalog/samples?since=<n>&rate=<1\|2\|5\|10>&epoch=<str>` | Operator | Returns buffered high-rate samples from `Sampler`. |
| `GET` | `/api/notify` | Admin (or local) | Returns `NotifySettings` (SMTP password omitted; `passwordSet: boolean` returned). |
| `POST` | `/api/notify` | Admin (or local) | Body: `NotifyInput`. Saves settings; returns `NotifySettings`. |
| `POST` | `/api/notify/test` | Admin (or local) | Sends test email/webhook; returns `NotifyResult[]` (`{ "target", "error" }`). |
| `GET` | `/api/custom-widgets` | Any | Returns list of valid custom widget manifests from `<project>/widgets/`, including `fields`, `size`, `bind` and optional `tags`. |
| `POST` | `/api/custom-widgets` | Engineer | Body: `{ "files": { "manifest.json": string, "widget.js": string } }`. Validates the manifest, rejects path traversal and oversized files, installs the folder, and returns the listing entry. |
| `GET` | `/api/custom-widgets/{plugin_id}/widget.js` | Any | Returns plugin JavaScript (`text/javascript`). |
| `GET` | `/api/custom-widgets/{plugin_id}/frame` | Any | Returns sandboxed HTML document (`Content-Security-Policy: FRAME_CSP`). |
| `GET` | `/api/scripts` | Any | Returns `ScriptStatus[]` for all project event scripts. |
| `POST` | `/api/scripts/{script_id}/run` | Admin (or local) | Body: `{}`. Runs script actions once immediately; returns `null`. |
| `POST` | `/api/scripts/{script_id}/enabled` | Admin (or local) | Body: `{ "enabled": boolean }`. Enables or disables script; returns `null`. |
| `GET` | `/api/reports` | Any | Returns `{ "generated": [...], "next": { [reportId]: ms } }`. |
| `GET` | `/api/reports/run/{report_id}?from=<ms>&to=<ms>&format=<html\|csv>` | Any | Generates on-demand report (`text/html` or `text/csv`). Max range 7 days. |
| `GET` | `/api/reports/files/{name}` | Any | Downloads a scheduled report file (`Content-Disposition: attachment`). |

## Command payloads (`POST /api/command`)

All commands are defined in `frontend/packages/model/src/protocol.ts` (`Command`) and handled in `Station.command()`:

| `kind` | Min role | Payload fields | Behaviour |
|---|---|---|---|
| `write` | Operator | `id: string`, `value: number \| boolean`, `expected: number \| boolean` | Writes a simulator tag or a writable OPC UA or Modbus tag. Fails if `expected` does not match current value, if a sequence is running, or if `plcLock` is active. |
| `ack` | Operator | `id: number` | Acknowledges alarm occurrence `id` (first operator wins). |
| `shelve` | Operator | `ruleId: string`, `minutes: 15 \| 60 \| 480 \| null`, `reason: string` | Shelves an alarm rule (1–120 char reason) and clears its active occurrence. |
| `unshelve` | Operator | `ruleId: string` | Removes an active shelf. |
| `opc` | Engineer | `connect: boolean`, `revision: string` | Connects or disconnects the OPC UA session. |
| `start` | Operator | `revision: string` | Starts the project's sequence program on the station (refused if hosted on a client PC, unless the server is in control in its place and no interrupted run waits for a decision). |
| `stop` | Operator | — | Stops the running sequence and halts simulator outputs (`pump`, `drain`). |
| `takeover` | Operator | `action: "continue" \| "dismiss"` | Continues the interrupted run of a lost client PC on the server, or gives it up. |
| `apply` | Operator | `index: number`, `revision: string` | Applies preset `index` of the project's `recipes`: `target` and `speed` on the simulator, and each of its PLC `values` through the `write` checks. Refuses the whole preset if any value fails a check; PLC write failures are reported together after the remaining writes. |
| `save` | Engineer (Admin to toggle scripts) | `project: Project`, `revision: string` | Validates and publishes a new project configuration; generates a new `revision`. |

## Live WebSocket (`GET /api/live`)

The current panel tries `/api/live` first and keeps `/api/stream` as well, so existing SSE clients keep working. Each WebSocket frame is JSON `{ "event", "data" }` with the same `stream`, `config`, `events` and `feed` payloads as SSE. Feed frames carry scoped values, quality and timestamps.

## Realtime stream (`GET /api/stream`)

UptimeHMI uses **Server-Sent Events** (`text/event-stream`, `X-Accel-Buffering: no`, `retry: 1500`). On connect, the server immediately sends `stream`, `config`, `events`, and `feed`.

A panel that posts a scope to `/api/stream/scope` receives only those tags in `feed.values` and `feed.quality`: one full frame, then frames with `"delta": true` that carry only the tags whose value or quality changed since the last frame (`null` when a value or mark became unavailable). Apply them with `applyFeed()` from `frontend/packages/model/src/protocol.ts`. Unscoped panels receive every value in every frame. `quality` is additive; panels that only read `values` keep working.

| Event name | Payload (`frontend/packages/model/src/protocol.ts`) | When sent |
|---|---|---|
| `stream` | `{ "id": string }` | First, on connect. The id to pass to `/api/stream/scope`. |
| `config` | `Config`: `{ "revision": string, "project": Project }` | On connect and whenever `revision` changes. |
| `events` | `Events`: `{ "alarms": Alarm[], "entries": Entry[], "shelves": Shelf[] }` | On connect and whenever alarms, audit entries, or shelves change. |
| `sample` | `Sample`: `{ "at": number, "values": Record<string, number \| boolean>, "quality"?: Qualities }` | When a new 1 Hz sample is committed. |
| `feed` | `Feed`: `{ "at", "values", "quality"?, "clients", "run", "opc", "modbus"?, "plcLock", "takeover"?, "delta"? }`. With several OPC UA PLCs, `opc.state` is `online` while any of them answers, and `opc.plcs` holds `state`, `message` and `lastRead` per endpoint. `modbus` has the shape of `opc` plus `devices`, the same status per device that has tags, and is sent when the project has a Modbus source. `takeover` is `{ "holding", "offer" }` while a client PC hosts the sequences and server takeover is on; `offer` is `null` or `{ "name", "step", "possible", "note", "auto" }` | Every 0.5 s tick and after commands. |
| `expired` | `{}` | When the caller's session expires; stream closes. |
| `stopped` | `{}` | When the station or projects server shuts down, or project is not running. |

## Projects supervisor endpoints

Available only on `uptimehmi-projects` / `uptimehmi-app --server`:

| Method | Path | Min role | Request / Response |
|---|---|---|---|
| `GET` | `/api/projects` | Server-wide Engineer | Returns list of project status objects (`id`, `name`, `pages`, `tags`, `state`, `panels`, `sequence`, `opc?`, `error?`, `plcs`, `alarms?`, `uptime`). Each entry of `plcs` has `kind` (`opc` or `modbus`), `name`, `address`, `state` (`off`, `connecting`, `online`, `retrying`) and `tags`, the number of tags. `alarms` (while running) has the `count` of active alarms and the `label` of the newest. `uptime` lists the last 24 hours, oldest first: `{ "from", "to", "state", "note" }` with `state` `ok`, `alarm`, `lost` (a PLC did not answer), `error` or `stopped`; time the server did not watch is a gap. |
| `POST` | `/api/projects` | Server-wide Engineer | Body: `{ "id": string, "action": "create" \| "start" \| "stop", "name"?: string, "folder"?: string }`. `folder` (Admin or local) gives a new project a [project folder](../guide/administration.md#keep-a-project-under-version-control). Returns updated project status. |
| `GET` | `/api/accounts` | Admin (or local) | Returns `Account[]` (`{ "name", "role", "projects" }`). |
| `POST` | `/api/accounts` | Admin (or local) | Body: `{ "name", "role", "password"?, "projects"? }`. Creates/updates account, revokes its other sessions, returns `Account[]`. While there are no accounts, the local engineer may create the first one, an `admin` without `projects`; sign-in is on from then. |
| `DELETE` | `/api/accounts/{name}` | Admin (or local) | Deletes account (cannot delete self or last admin), revokes its sessions, returns `Account[]`. |

### Sign-in log

Registered on `uptimehmi-projects` by `signin_log.install_signin_log()`. The local engineer has no access.

| Method | Path | Min role | Request / Response |
|---|---|---|---|
| `GET` | `/api/sign-ins?file=<name>` | Admin | `{ "files": [{ "name", "size" }], "file": name, "entries": Entry[] }`, newest first, up to 200 entries of one file (the newest by default). `Entry` is `{ "at", "event": "signed-in" \| "signed-out" \| "refused" \| "log-deleted", "user", "role", "address", "file"? }`. |
| `GET` | `/api/sign-ins/{name}` | Admin | Downloads one file (JSON Lines). |
| `DELETE` | `/api/sign-ins/{name}` | Admin | Deletes one file, logs that, and returns the same as `GET /api/sign-ins`. |

### Usage ping

Registered on `uptimehmi-projects` by `usage_ping.install_usage_ping()`. See [Usage ping](../guide/administration.md#usage-ping).

| Method | Path | Min role | Request / Response |
|---|---|---|---|
| `GET` | `/api/usage-ping` | Admin (or local) | `{ "enabled", "available", "sentAt", "next" }`. `next` is the next message word for word, `null` while it is off. `available` is `false` with `UPTIME_HMI_USAGE_PING=0`. |
| `POST` | `/api/usage-ping` | Admin (or local) | Body: `{ "enabled": boolean }`. Returns the same as `GET`. |

### Problem report

| Method | Path | Min role | Request / Response |
|---|---|---|---|
| `GET` | `/api/problem-report` | Admin (or local) | A ZIP file with `report.txt` and `logs/*.log`, without private data. See [Problem report](../guide/administration.md#problem-report). |

### PLC addresses and certificates

Registered on `uptimehmi-projects` by `plc_access.install_plc_access()`. Fingerprints are SHA-256 with colons.

| Method | Path | Min role | Request / Response |
|---|---|---|---|
| `GET` | `/api/plc-access/{project}` | Engineer | `{ "addresses": [{ "url", "removable", "secure", "login": name \| null, "certificate": PlcCertificate \| null }], "waiting": Certificate[], "trusted": Certificate[], "own": Certificate \| null }`, where `Certificate` is `{ "fingerprint", "name", "until" }`. `PlcCertificate` adds `trusted`, `shown` (the PLC presented it) and `differs` (it is not the imported file). |
| `POST` | `/api/plc-access/{project}` | Admin (or local) | Body: `{ "action": "approve" \| "withdraw", "url" }` `{ "action": "login", "url", "name", "password" }`, `{ "action": "logout", "url" }`, `{ "action": "trust" \| "distrust", "fingerprint" }`, `{ "action": "add-trusted", "certificate", "url"? }` (with `url`, the file belongs to that PLC), `{ "action": "create-certificate" }` or `{ "action": "install-certificate", "certificate", "key", "password"? }`. Files are base64. Passwords are never returned. Takes effect at once, is logged in the activity log and returns the new state. |
| `GET` | `/api/project-folder/{project}` | Engineer | `{ "folder": string \| null, "state": "off" \| "waiting" \| "saved" \| "changed" \| "unusable", "message", "both": boolean }`. |
| `POST` | `/api/project-folder/{project}` | Admin (or local) for `set` and `remove`, Engineer otherwise | Body: `{ "action": "set", "folder" }`, `{ "action": "remove" \| "load" \| "keep" }`. `load` publishes the folder's version, `keep` replaces it. Returns the new state. |
| `POST` | `/api/plc-access/{project}/test` | Engineer | Body: `{ "url" }`, an allowed address. Connects to that PLC once and disconnects. Returns `{ "ok", "message", "access" }`. |
| `GET` | `/api/plc-access/{project}/certificate` | Engineer | Downloads the project's own OPC UA certificate (DER). `404` while there is none. |

## Data logging endpoints

Registered on `uptimehmi-projects` by `datalog.install_datalog()`:

| Method | Path | Auth | Request / Response |
|---|---|---|---|
| `POST` | `/api/datalog/grants` | Session (Operator+) | Body: `{ "project": string, "client": string }`. Issues `{ "token": string }`. |
| `GET` | `/api/datalog/{project}/check` | `Bearer <grant>` | Activates grant (revoking older grants for that client+project) and returns `{ "user", "role", "client" }`. |
| `GET` | `/api/datalog/{project}/samples` | `Bearer <grant>` | Proxies `since`, `rate`, `epoch` to the project worker's `/api/datalog/samples`. |
| `POST` | `/api/datalog/{project}/upload` | `Bearer <grant>` | Body (max 1 MiB): `{ "chunks": [...] }`. Returns `204` with `X-UptimeHMI-Ack: <seq>`. |
| `GET` | `/api/datalog/{project}/plan?pending=<n>` | `Bearer <grant>` | A client's check-in with its queued batch count. Returns `{ "every": minutes (0 = continuous), "request": ms, "cover": bool }`. |
| `POST` | `/api/datalog/{project}/presence` | `Bearer <grant>` | A client's sign of life every 2 s: `{ "name", "state", "config" }`. After 6 s without one that says `logging`, the server logs in its place. |
| `GET` | `/api/datalog/{project}/source` | `Bearer <grant>` | The project's OPC UA source for logging straight from the PLC: `{ "opc": { "endpoint", "tags" }, "approved": bool, "trusted": string[] }`. `trusted` holds the trusted PLC certificates (base64 DER). |
| `GET` | `/api/datalog/{project}/server` | Session (project member) | `{ "every", "request", "cover", "clients": [{ "client", "seen", "pending", "synced" }], "logging": <server logger status> }`. |
| `POST` | `/api/datalog/{project}/schedule` | Session (Engineer+) | Body: `{ "every": 0 \| 15 \| 60 \| 360 \| 1440 }`. Returns the plan. |
| `POST` | `/api/datalog/{project}/fill-in` | Session (Engineer+) | Body: `{ "cover": bool }`. Whether the server logs for a PC that stopped. Returns the plan. |
| `GET` | `/api/clients` | Session (server Engineer+) | Client PCs: `[{ "id", "name", "online", "seen", "projects": [{ "id", "name", "running", "logging", "sequences" }] }]`. |
| `POST` | `/api/clients/forget` | Session (server Engineer+) | Body: `{ "project", "client" }`. Stops logging for a lost PC. Returns the list. |
| `POST` | `/api/datalog/{project}/sync-now` | Session (Engineer+) | Sets `request` to now, so every client sends its queue at its next check-in. Returns the plan. |
| `POST` | `/api/datalog/{project}/server-logging` | Session (Engineer+) | Body: `{ "enabled", "tags", "rate", "formats", "rotation" }`. The server picks the folder. Returns the server logger status. |

## Sequence host endpoints

Registered on `uptimehmi-projects` by `sequence_registry.install_sequence_hosts()`:

| Method | Path | Auth | Request / Response |
|---|---|---|---|
| `GET` | `/api/sequence-hosts/{project}` | Session (project member) | Returns host assignment, online status, active run report, and paired `clients`. |
| `POST` | `/api/sequence-hosts/{project}/assign` | Session (Engineer+) | Body: `{ "host": "server" \| "<client-id>" }`. Moves or schedules sequence host transfer. |
| `POST` | `/api/sequence-hosts/{project}/stop` | Session (Operator+) | Queues a remote stop request for the assigned client PC (`202`). |
| `POST` | `/api/sequence-hosts/{project}/grants` | Session (Operator+) | Body: `{ "client": string }`. Issues a run grant `{ "token": string }`. |
| `POST` | `/api/sequence-hosts/{project}/visit` | Session (project member) | Body: `{ "client": string }`. A one-time ticket (60 s) with which that PC lets this person use its own screens: `{ "ticket": string }`. |
| `POST` | `/api/sequence-hosts/clients` | Session (Engineer+) | Body: `{ "client": string, "name": string }`. Pairs a client PC; returns `{ "token": string }`. |
| `POST` | `/api/sequence-host/{project}/authorize` | `Bearer <machine-token>` | Body: `{ "grant": string }`. Validates an operator run grant; returns `{ "name", "role" }`. |
| `POST` | `/api/sequence-host/sync` | `Bearer <machine-token>` | Body (max 256 KiB): `{ "projects": { ... } }`. Heartbeat, release handshake, and config sync. |
| `POST` | `/api/sequence-host/{project}/journal` | `Bearer <machine-token>` | Body (max 256 KiB): `{ "entries": [...] }`. Appends up to 200 deduplicated audit entries; returns `{ "ack": seq }`. |
| `POST` | `/api/sequence-host/{project}/document` | `Bearer <machine-token>` | The PC's copy: `{ "digest", "project", "widgets", "users", "at" }`. `users` lists the people who used the project on that PC with a scrypt check value, or is `null` without accounts. |
| `POST` | `/api/sequence-host/{project}/visitor` | `Bearer <machine-token>` | Body: `{ "ticket" }`. Returns who it was issued to: `{ "name", "role" }`. |
| `POST` | `/api/sequence-host/{project}/missed` | `Bearer <machine-token>` | Samples and alarms from the time the server was off. |
| `GET` | `/api/shared-tags/{project}` | Session (Engineer+) | The tags other projects offer to this one. |

### A main PC's own screens

`station.client.local.site` serves the panel on `http://127.0.0.1:<port>` of the client PC, with the station endpoints of the projects that run there. Saves are refused, and engineers act as operators.

| Method | Path | Auth | Request / Response |
|---|---|---|---|
| `POST` | `/api/go-on` | Key | Body: `{ "key": string }`. Signs in the window that moved over from the server. |
| `GET` | `/api/this-pc` | None | `{ "server": string, "online": bool }`: whether the server is back, and where. |

## Hub monitor endpoints

Served by `uptimehmi-hub`:

| Method | Path | Auth | Request / Response |
|---|---|---|---|
| `POST` | `/api/stations/{station}/samples` | `Bearer <station-token>` | Body (max 512 KiB): sample batch JSON. Returns `204` with `X-UptimeHMI-Ack: <last-id>`. `409` on conflicting sample ID. |
| `GET` | `/` | Basic (`viewer:<password>`) | HTML overview page of all configured stations. |
| `GET` | `/api/stations` | Basic (`viewer:<password>`) | JSON status array for all configured stations. |
| `GET` | `/api/stations/{station}/history?since=<ms>&end=<ms>&limit=<1..500>` | Basic (`viewer:<password>`) | Returns archived samples (default `limit=100`), including `quality` when the station sent it. |

## Error responses

Errors are returned as a JSON string message (e.g. `"Engineer access required"`) with an appropriate HTTP status:

- `400`: Validation error (`InputError`), malformed JSON, or body exceeding the limit (`Request body is too large`). Default 128 KiB; `/api/command` uses the save cap; `/api/custom-widgets` uses the install cap.
- `401`: Missing/expired session or invalid credentials/grant.
- `403`: Insufficient role, unassigned project, or `Guard` origin/header rejection.
- `404`: Unknown resource or disallowed HTTP method (`405` is normalized to `404` by `install_errors`).
- `409`: State conflict (project not running, sequence active, duplicate ID, conflicting sample ID).
- `429`: Login rate-limit cooldown.
- `500` / `503` / `507`: Internal fault, server shutting down, or storage write failure.

## Related

- [Architecture](architecture.md)
- [Project schema](project-schema.md)
- [Security](security.md)
- [Operating guide](../guide/operating.md)
- [Documentation home](../README.md)
