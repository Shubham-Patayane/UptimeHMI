# Data and reports

This page explains where UptimeHMI keeps process data and how to get it out: the built-in history behind trends, data logging to files on client PCs, and scheduled or on-demand reports.

## Contents

- [Built-in history](#built-in-history)
- [Data logging](#data-logging)
- [Reports](#reports)
- [Other exports](#other-exports)
- [Related](#related)

## Built-in history

Every station records its tags automatically. You do not need to configure anything.

- Samples are taken at 1 Hz and include every simulator, OPC UA, Modbus and calculated tag that has a valid value, plus each tag's quality (status, source timestamp, good and stale). The station holds a few snapshots and writes them in a batch.
- Samples and ended alarms are kept for `UPTIME_HMI_RETENTION_DAYS` (7 by default) and pruned hourly. Activity entries are kept permanently and cannot be edited or deleted.
- History is stored in SQLite by default. An optional TimescaleDB store can be enabled with `UPTIME_HMI_TIMESCALE_DSN` after installing the `timescale` extra. An optional InfluxDB store can be enabled with `UPTIME_HMI_INFLUX_URL`. If that server or driver is missing, the station keeps SQLite and reports the historian status. Reports read samples through the historian, so they follow whichever store is healthy.
- **Trends** shows this history live, or one hour at a time with **Ending at** and **Query**. Windows longer than one hour are downsampled. Bad or stale samples are drawn as gaps. Each trend CSV holds all tags of one source with an ISO 8601 UTC timestamp column. See [Trends](operating.md#trends).
- History is stored per tag ID. It continues when you change a mapping's NodeId or endpoint.

## Data logging

Data logging records chosen signals at up to 10 Hz into CSV or SQLite files. Use it for commissioning, troubleshooting or longer records than the 7-day history.

It runs in two places, and both need a projects server:

- **On a PC**, inside the UptimeHMI client app, so each PC writes its own files. A PC can read its values from the server or straight from its PLC, and can send a copy to the server on the server's sync schedule.
- **On the server**, for a project an engineer turned it on for, independent of any PC.

### Set up logging on a PC

1. On the PC, open **UptimeHMI** and select **Start** under **Client**. Choose the server and select **Connect**. Leave the app running, otherwise logging stops.
2. In the project window that opens, open **Data logging** (Operator role or higher).
3. Under **Logging settings on this PC**:
   - Tick **Log the selected signals on this PC**.
   - Choose **Read values from**: **The server (all signals)** or **The PLC, directly from this PC**. See [Read the PLC directly](#read-the-plc-directly).
   - Choose **Signals** (**All** or **None** for quick selection). Each signal shows where it comes from: **OPC UA**, **MODBUS**, **CALC** or **SIMULATOR**.
   - Choose the **Sample rate**: 1, 2, 5 or 10 Hz.
   - Under **Save as**, tick **CSV files**, **SQLite database** or both.
   - Choose **New CSV file**: **Every 15 minutes**, **Every hour**, **Every 6 hours** or **Every 24 hours**. Boundaries are in UTC.
   - Enter the **Folder on this PC** as a full path, for example `C:\UptimeHMILogs`. The default is `Documents\UptimeHMI logs` in your user folder.
   - Optionally tick **Also send logged data to the server**.
4. Select **Save logging settings**. The page confirms **Saved. This PC applies the new logging settings now.**

The **This PC** card shows the logging state, rows written, the current file, the last row, empty cells, the measured source rates and, with sync on, the server sync state with its schedule, the batches waiting and the next scheduled send.

![Hot water plant controls, a typical source of logged signals](../images/hot-water-controls.png)

### Read the PLC directly

With **Read values from** set to **The PLC, directly from this PC**, the client app opens its own OPC UA session to the project's PLC and reads it at the logging rate. Logging then goes on while the server is unreachable.

- Only OPC UA signals are logged. Simulator, Modbus and calculated signals exist only on the server, so their cells stay empty. The page warns when such signals are selected.
- The PLC must trust this PC's OPC UA certificate. It is the same identity a [main PC](server-and-clients.md#set-up-the-main-pc) uses, so a PC trusted for one is trusted for both. Select **Save PLC certificate…** on the **Client** card of the UptimeHMI window and load the file into the PLC's list of trusted clients. The PC accepts the PLC certificates trusted on the server.
- An administrator must [allow the PLC's address](plc-and-automation.md#approve-and-trust-a-real-plc) for the project. Otherwise the page shows **Waiting for the PLC · The server has not approved this OPC UA endpoint**.
- The PC fetches the PLC connection and mappings from the server and keeps a copy, checking for changes every minute. After a restart without the server it starts from that copy.
- If the operator who saved the settings loses access, logging stops with **Logging access ended**, as with logging from the server.

### What the files contain

| Format | File | Content |
| --- | --- | --- |
| CSV | `<project>_<YYYYMMDD_HHMMSS>.csv` | A `timestamp` column (ISO 8601, UTC, milliseconds) and one column per signal. On/off values are `1` and `0`. When the logger has quality, each signal also gets `<tag>.quality` (status text) and `<tag>.sourceAt` (ISO 8601 source time). A new file starts at each rotation boundary and whenever the signal selection changes. |
| SQLite | `<project>.sqlite` | One table `samples(ts, tag, value, quality, sourceAt)` with real readings only. `ts` and `sourceAt` are milliseconds since 1970 (UTC). Older files gain the extra columns when they are opened. |

A cell is empty when its source produced no new reading since the previous row. Rows with no new reading at all are not written, so a slow source never appears as repeated values. Simulator signals change twice a second, so at 5 or 10 Hz their cells are often empty. OPC UA is read faster while a logger asks for more, up to the logger's rate.

### Server copy and outages

- With **Also send logged data to the server** off, the server stores none of this data.
- With it on, the server keeps a copy per PC and project under `data/projects/<project-id>/datalog/<client>/`, written with the same formats and rotation. Rows wait in a local outbox on the PC until the server accepts them, so a server outage or a restart loses nothing.
- When reading from the server, logging pauses while the server is unreachable and the page shows **Waiting for the server**, then resumes when the server answers. When reading the PLC directly, logging goes on and the rows wait in the outbox.
- If the operator who saved the settings loses access, logging stops with **Logging access ended**. Save the settings again with a valid account.

### When a PC stops logging

When a PC that should be logging goes silent for 6 seconds, or reports that it cannot log (for example because its disk is full), the server logs the same signals in its place and hands back once the PC logs again.

- Files go to `data/projects/<project-id>/datalog-cover/<client>/`, in the PC's formats and rate. They stay on the server and are not copied to the PC.
- Expect a hole of up to about 10 seconds in the record while the server makes sure the PC is gone. The 1 Hz history has no such hole.
- The project must run on the server, and signals from a PLC need the server's own connection to it.
- The activity log records **Server took over logging** and **Server ended stand-in logging**.
- This also works when **Also send logged data to the server** is off, and after a server restart.
- An engineer can turn it off per project: **Data logging**, **Server sync**, **Log on the server while a PC that should be logging is gone**. When a PC is removed for good, select **Stop covering** under **Client PCs** on the **System map** of the server.

### Sync schedule and Sync now

The server decides when PCs send their logged data. On the **Data logging** page, the **Server sync** card holds the plan for the project. You need the Engineer or Admin role to change it.

- **PCs send logged data**: **Continuously** (the default), **Every 15 minutes**, **Every hour**, **Every 6 hours** or **Every 24 hours**. A PC sends everything queued when its slot comes round, then waits for the next one.
- **Sync now** asks every PC of the project to send what is queued at once. PCs check the plan every 15 seconds, so they start within that time.
- Below the plan, each PC that checked in since the server started is listed with its last contact, the batches waiting on it and its last upload.

The plan applies only to PCs with **Also send logged data to the server** on. A changed plan also makes each PC send once straight away.

### Logging on the server

The **Logging on the server** card logs a project on the server itself, with no client app involved. Use it when a record must not depend on any PC being on. You need the Engineer or Admin role.

1. Tick **Log the selected signals on the server**.
2. Choose the **Signals**, **Sample rate** (1, 2, 5 or 10 Hz), **Save as** formats and **New CSV file** rotation, as for a PC.
3. Select **Save server logging**.

Files go to `data/projects/<project-id>/datalog-server/`, in the same formats as on a PC. The server logs while the project runs and shows **Waiting for the server · Project is not running.** while it is stopped. Logging resumes by itself when the project starts again, including after a server restart.

## Reports

![Reports page with definitions and a preview](../images/reports.png)

Reports summarise a period of history: tag statistics, alarms, sparklines and activity. You can run them on demand or on a schedule, view them in the browser, print them to PDF and download CSV.

### Define a report

Engineers create and edit report definitions on **Reports**.

1. Select **New report**.
2. Set the **Name** (up to 48 characters).
3. Tick up to 32 numeric **Tags**.
4. Tick the **Sections**: **Tag statistics**, **Alarms**, **Trend sparklines** and **Activity**.
5. Choose the **Default period**: **Last 8 h shift**, **Last 24 h**, **Last 7 days** or **Custom range**.
6. Choose the **Schedule**:
   - **On demand only**.
   - **Daily at** a time.
   - **Every 8 h shift from** a time, which runs at that time and every 8 hours after it.
   For scheduled reports, set **Keep latest** (1–100 stored runs).
7. Select **Save report**.

Custom-range reports run on demand only. Scheduled times use the station's clock, and each run covers the default period ending at the scheduled time. A run missed while the station was stopped is not replayed. A project holds up to 16 report definitions.

### Run and view a report

Any signed-in user can run reports.

1. Select **Select** on a report definition.
2. In **Run**, choose the **Period**. For **Custom range**, set **From** and **To**.
3. Select **Run now** for an HTML preview, or **CSV** to download the data.
4. In the preview, select **Print / Save as PDF** or **HTML** to download it.

A report covers at most 7 days and cannot start earlier than the 7-day history allows.

**Scheduled reports** lists stored runs with **View** and **CSV**. Stored runs are kept in the project's `reports` folder (`data/projects/<project-id>/reports/` on a projects server) and pruned to each definition's **Keep latest** count. Deleting a definition keeps its stored files.

## Other exports

| What | Where | Format |
| --- | --- | --- |
| Activity log | **Activity log** → **Export CSV** | CSV of the filtered entries |
| Trend data | **Trends** → **Simulator CSV** or OPC UA CSV | CSV per source |
| Whole project | **Project** → **Export JSON** | Screens, sequence, presets, alarm rules and OPC UA configuration; no accounts, history or live values |
| Screens only | **Project** → **Export bundle** | Layout and OPC UA configuration as a `.uptime_hmi.json` bundle (engineers) |

See [Administration](administration.md#back-up-and-move-projects) for importing.

## Related

- [Operating the HMI](operating.md#trends)
- [Alarms and notifications](alarms-and-notifications.md)
- [Administration](administration.md)
- [Architecture reference](../reference/architecture.md)
