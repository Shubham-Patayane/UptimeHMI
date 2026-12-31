# Getting started

This page takes you from a fresh clone to a running demo plant in a browser: a hot water and heat pump plant with its own simulated PLC. It also explains the three ways to run UptimeHMI so you can pick the one that matches your installation.

## Contents

- [Before you begin](#before-you-begin)
- [Install](#install)
- [Choose how to run UptimeHMI](#choose-how-to-run-uptimehmi)
- [Run the demo plant](#run-the-demo-plant)
- [Run a single standalone station](#run-a-single-standalone-station)
- [Use the desktop launcher](#use-the-desktop-launcher)
- [Stop everything](#stop-everything)
- [Next steps](#next-steps)
- [Related](#related)

## Before you begin

You need:

| Tool | Version | Used for |
| --- | --- | --- |
| Windows | 11 (10 should work, not tested) | The only supported system for now. macOS and Linux [will follow](../ROADMAP.md) |
| [uv](https://docs.astral.sh/uv/) | current | Installs Python 3.14 and the backend dependencies |
| Node.js and npm | Node 24.12 or later | Builds the browser client (not needed at runtime) |
| A modern browser | Chromium-based or Firefox | Panels, designer and engineering pages |

Run every command from the repository root. The examples use PowerShell and assume `C:\Git\UptimeHMI`.

## Install

```powershell
cd C:\Git\UptimeHMI
uv sync
npm install -g pnpm@9.15.9
pnpm --dir frontend install
pnpm --dir frontend build
```

`pnpm --dir frontend build` writes the client to `frontend/apps/hmi/dist/`. Every server serves the client from there, so rebuild after you pull new frontend changes.

## Choose how to run UptimeHMI

| Entry point | Default address | Use it when |
| --- | --- | --- |
| `uv run uptimehmi-projects` | `http://127.0.0.1:4188/projects` | One server hosts several independent projects (lines, machines), each with its own screens, PLC connection, alarms and history. Recommended. |
| `uv run uptimehmi-station` | `http://127.0.0.1:4178/` | One PC runs one station with a simulated water transfer skid. |
| `uv run uptimehmi-app` | Opens a window | You want a guided setup: the launcher configures a projects server with accounts and HTTPS, or connects a client PC to one. |

The projects server and the standalone station are independent. You do not need both.

## Run the demo plant

On its very first start, the projects server adds the demo project **Hot water & heat pump** (`hot-water`). It talks to a simulated PLC on this PC. In the packaged app, start **Server** and **Heating plant** in the start window and continue with step 4.

1. **Only if the demo project is missing, seed it.** The projects server must not be running, because the seeder takes the same directory lock.

   ```powershell
   uv run --no-sync python -m station.plant_demo
   ```

   > **Warning**
   > With `--reset` the seeder first deletes **every** project in `data/projects`, including projects you created yourself. Without it, the seeder only adds the project and refuses if its ID already exists.

2. **Start the heating PLC** in a second terminal:

   ```powershell
   uv run uptimehmi-opc-demo --plant heating
   ```

   Wait for the line that shows `opc.tcp://127.0.0.1:4848/uptimehmi`.

3. **Start the projects server** in the first terminal:

   ```powershell
   uv run uptimehmi-projects
   ```

   The simulated PLC is always approved and needs no certificates.

4. **Open the server** at `http://127.0.0.1:4188/projects`. On loopback without configured accounts you are signed in automatically as **Local engineer**. If your server has accounts, sign in with an engineer or admin account. To turn on sign-in, select **Set up sign-in**; see [Turn on sign-in](administration.md#turn-on-sign-in).

5. **Start the project.** Open **Control room** in the side menu. The project shows **Stopped**. Select **Start**. The state changes to **Running**.

6. **Open a panel.** Select **Open** in the row of the project. The operator view opens in a new tab.

7. **Connect the PLC.** In the panel, open **PLC connection** in the side rail and select **Connect**. The status changes to online, and the screens fill with live values.

![The Control room with several projects](../images/control-room.png)

> **Note**
> Starting a project by hand never opens an OPC UA connection. Select **Connect** on **PLC connection** after every project start. Modbus devices connect by themselves.

Continue with [Demo plant](demo-plants.md) for a guided tour.

## Run a single standalone station

```powershell
uv run uptimehmi-station
```

Open `http://127.0.0.1:4178/`. The station starts a simulated water transfer skid (tank level, flow, temperature, pressure, pump, drain, level target and pump speed) and stores its data in `data/station.sqlite`. Open a second tab at `http://127.0.0.1:4178/#screens` to see the operator screens update from the first tab.

Change the port with `UPTIME_HMI_PORT`. The projects server uses `UPTIME_HMI_PROJECTS_PORT`. See [Configuration](../reference/configuration.md) for every setting.

## Use the desktop launcher

`uptimehmi-app` is the entry point of the packaged Windows executable. From source, run:

```powershell
uv run uptimehmi-app
```

It opens the **UptimeHMI** start window, the only window of the app. It has a card for each part this PC can run: **Server**, **Client**, and the simulated **Heating plant** and **Modbus tank** PLCs. The simulated PLCs answer this PC only, unless you [open them to other PCs](demo-plants.md#connect-from-another-pc). The screens open in your browser. Each part writes its output to `logs/<part>.log` (**Open logs folder**). Closing the window stops everything started from it, so it asks first while something runs. Minimise it to keep everything running.

![The UptimeHMI start window with the Server card, the Client card and the simulated PLCs](../images/start-window.png)

For a shortcut, `uptimehmi-app --client` opens the window and connects to the last server by itself. Without a window you can run a server that is already set up with `uptimehmi-app --server`, and a simulated PLC with `uptimehmi-app --opc-demo heating` (or `--modbus-demo`).

- **Server:** select **Set up a server** and fill in **Reachable at**, **Port** (4188 by default), **Administrator name** and **Password** (at least 14 characters). **Create and start** writes the server settings, creates an HTTPS certificate, opens the server in the browser and shows its fingerprint on the card, which clients compare on first connection.
- **Client:** select **Search** or enter the **Server address**, and optionally the **Project of this PC** to open one project directly. Select **Connect**, compare the fingerprint on first connection, and the screens open. **Show screens in** offers the browser, a window of the app, or the full screen.

Client PCs are also where [data logging](data-and-reports.md#data-logging) and the [main PC](server-and-clients.md) of a project run. See [Administration](administration.md#set-up-a-server-and-client-pcs) for the complete procedure.

## Stop everything

Press Ctrl+C in each terminal. Stop the projects server before you back up or copy `data/`.

> **Note**
> After a server restart, projects that were running start again and reopen their PLC connections. Projects you stopped stay **Stopped**, and no sequence resumes.

## Next steps

- Operators: [Operating the HMI](operating.md)
- Engineers: [Screen designer](screen-designer.md), then [PLC and automation](plc-and-automation.md)
- Administrators: [Administration](administration.md)

## Related

- [Demo plant](demo-plants.md)
- [Troubleshooting](troubleshooting.md)
- [Configuration reference](../reference/configuration.md)
- [Development reference](../reference/development.md)
