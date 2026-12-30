# Troubleshooting

This page lists common problems, what causes them and how to fix them. Each entry starts with what you see. If your problem is not listed, check the server console and the project's **Activity log**, which record most failures with a reason.

## Contents

- [Widgets show "No signal"](#widgets-show-no-signal)
- [A project is stopped after a server restart](#a-project-is-stopped-after-a-server-restart)
- [OPC UA does not connect](#opc-ua-does-not-connect)
- [Modbus does not connect](#modbus-does-not-connect)
- [The demo PLC refuses a non-default port](#the-demo-plc-refuses-a-non-default-port)
- [A PLC write is rejected](#a-plc-write-is-rejected)
- [PLC controls are locked with a padlock](#plc-controls-are-locked-with-a-padlock)
- [Event scripts do nothing](#event-scripts-do-nothing)
- [Camera shows "Camera offline" on an HTTPS panel](#camera-shows-camera-offline-on-an-https-panel)
- [The server does not start: port in use](#the-server-does-not-start-port-in-use)
- [The server refuses to start on a network address](#the-server-refuses-to-start-on-a-network-address)
- [The seeder refuses to run](#the-seeder-refuses-to-run)
- [The designer cannot save](#the-designer-cannot-save)
- [Data logging says the page was not opened from the app](#data-logging-says-the-page-was-not-opened-from-the-app)
- [User changes are lost after a restart](#user-changes-are-lost-after-a-restart)
- [The Nuitka build fails with path errors](#the-nuitka-build-fails-with-path-errors)
- [Related](#related)

## Widgets show "No signal"

**Cause.** The widget's value is unavailable. For PLC tags this almost always means the project is not connected to its PLC. It can also mean a bad reading, a reading overdue for 3 seconds, or a calculated tag with a missing input.

**Fix.**

1. Open **PLC connection** and check the status. If OPC UA shows **Disconnected**, select **Connect**. Modbus connects by itself.
2. If it shows a retry message, check that the PLC (or demo PLC) is running and reachable.
3. In **Tag monitor**, check which tags are unavailable. A single unavailable tag points to a wrong NodeId or Modbus address, an unsupported data type or a bad status on the PLC.

## A project is stopped after a server restart

**Cause.** The projects server restarts only the projects that were running. A project stays **Stopped** if someone stopped it, if it could not start (open its row to see why), or if the server runs with `UPTIME_HMI_RESUME_PROJECTS=0`. No sequence resumes after a restart.

**Fix.** In the **Control room** (`/projects#control-room`), select **Start** on each project you need, then **Connect** on its **PLC connection** page.

## OPC UA does not connect

| Message or symptom | Cause | Fix |
| --- | --- | --- |
| An engineer cannot choose the address under **Add PLC** | Only allowed addresses are listed | An administrator adds the PLC, which also allows its address. See [Approve and trust a real PLC](plc-and-automation.md#approve-and-trust-a-real-plc). |
| **Address not allowed** | The project was imported, or the address was removed | An administrator selects **Allow address** in the **Settings** of the PLC, or enters another address there. |
| A message to check certificate trust and security policy | The PLC certificate is not trusted, the PLC does not trust the station, or the PLC does not offer SignAndEncrypt with Basic256Sha256 | In the **Settings** of the PLC, check the fingerprint and select **Trust this PLC**. Then select **Download this server's certificate** and load it into the PLC. |
| **This PLC asks for a user name and password** | The PLC does not let in anonymous users | An administrator selects **Set PLC sign-in** in the **Settings** of the PLC. |
| **The PLC refused the user name or password** | Wrong name or password, or the PLC locked the user | Correct it under **Change PLC sign-in**. Saving tries again at once; otherwise the station waits 10 minutes. |
| **This PLC does not accept a user name. Remove the sign-in.** | The PLC allows only anonymous users | **Change PLC sign-in** › **Remove PLC sign-in**, or allow users in the PLC. |
| It worked before, and stopped after a new certificate was created or installed | The PLC still trusts the old one | Download this server's certificate and load it into the PLC again. |
| Connection works for a demo PLC on port 4848 only when started without `--secure` | UptimeHMI always connects to the demo endpoint without security | Start the demo PLC without `--secure` on its default port. |
| Only some values are missing, and the status shows for example **1 of 2 online** | One of the project's PLCs does not answer | **PLCs of this project** on **PLC connection** shows which one and why. The others keep running. |
| Values disappear every few seconds | The PLC answers slower than 3 seconds | Check the network and the PLC load. Readings older than 3 s are treated as unavailable. |

## Modbus does not connect

| Message or symptom | Cause | Fix |
| --- | --- | --- |
| The device does not answer | Wrong address or port, or a firewall between the server PC and the device | Check both, then select **Test connection**. The server PC must reach the device; your panel does not have to. |
| The connection works, but one tag shows **The device has no such address** | The address or the table is wrong | Compare it with the manual. Manuals often count from 1, UptimeHMI from 0. |
| **The unit behind the gateway did not answer** | Wrong **Unit ID** | Edit the device and enter the unit number of the device behind the gateway. |
| A 32-bit number is nonsense | The device sends the two halves in the other order | Change **32-bit numbers** in the device's settings, or choose another **Number format**. |
| The connection drops when another program is open | Many devices accept only one or two connections | Close the other program. |

## The demo PLC refuses a non-default port

**What you see.** `uptimehmi-opc-demo` exits with `--secure is required for any port but 4848`.

**Cause.** Only the plant's default port runs without security, because only the two default endpoints are trusted without certificates.

**Fix.** Use the default port, or add `--secure`. A secure demo on another port is an ordinary external server for UptimeHMI: allow its address and trust its certificate. The demo prints its server certificate path and the folder where it trusts client certificates.

## A PLC write is rejected

The toast and the activity log (**PLC write rejected** or **PLC write failed: …**) give the reason.

| Message | Fix |
| --- | --- |
| **Read-only account** | Sign in with an Operator, Engineer or Admin account. |
| … **may not write** … | The mapping lists the roles that may write it. Sign in with a listed role, or ask an engineer to change **Roles that may write**. |
| … **is read-only. An engineer can allow HMI writes on PLC connection.** | An engineer ticks **Allow writes from HMI** on the mapping. |
| **PLC not connected. Writes are never queued.** | Connect OPC UA, then retry. |
| **Tag changed on another panel. Check and retry.** | Someone changed the value first. Check the new value and try again. |
| **No reply within 3 s. Check the PLC value before retrying.** | The PLC may have applied the value. Check the reading before you write again. |
| `BadUserAccessDenied`, `BadNotWritable`, `BadOutOfRange` | The PLC refused the write. Give the user the station signs in as (or the anonymous user) write access on that node, or write a value inside the PLC's range. |
| Controls are disabled while a sequence runs | Wait for the sequence to finish or stop it on **Sequences**. |

## PLC controls are locked with a padlock

**Cause.** A client PC hosts this project's sequences. The station blocks manual PLC writes while that PC runs a sequence, or while it has not reported for 5 seconds (it might be running on its own).

**Fix.**

- If a sequence runs on the PC, wait for it to finish or stop it.
- If the PC is offline, bring it back online with **UptimeHMI** connected, or press **Stop sequences** on its **Client** card. Writes resume within about a second of its next idle report.
- If the PC is lost for good, restore it or its client data folder on a replacement PC.
- To let the server stand in next time, set up [server takeover](server-and-clients.md#let-the-server-take-over). It needs a small change in the PLC program.

## The page does not move to the main PC when the server is off

**Cause.** Only the page opened by the client app moves, and only after this PC received its copy of the project.

**Fix.**

- On **Sequences**, check that the card says **Runs on · … (this PC)** and shows no problem.
- Use the project on that PC for a moment while the server is on, so the PC knows who you are.
- Select **Open screens** on the **Client** card. While the server is off, it opens this PC's own screens.

## Event scripts do nothing

**Cause.** New and seeded scripts start disabled. Only an admin, or the local user on a loopback server without accounts, can enable them.

**Fix.** On **Logic**, an admin ticks **Enabled** on the script. Check the script's status line: **Skipped** with **Condition false** means the **Only when** condition was not met, and a skipped trigger while a run is active is reported too. Use **Run now** to test the actions once.

## Camera shows "Camera offline" on an HTTPS panel

**Cause.** The panel page uses HTTPS but the camera serves `http://`. Browsers treat such images as mixed content and may block them. The camera may also be unreachable from the panel PC, because the browser loads the image directly.

**Fix.** Use a camera URL that serves HTTPS with a certificate the panel PCs trust, and check that each panel PC can open the camera URL in its browser.

## The server does not start: port in use

**What you see.** The server exits with an error that the address is already in use (on Windows: only one usage of each socket address is normally permitted).

**Cause.** Another process, often a second UptimeHMI server, already listens on the port: 4188 for the projects server, 4178 for the standalone station, 4848 for the demo PLC.

**Fix.** Find and stop the other process, or choose another port with `UPTIME_HMI_PROJECTS_PORT` or `UPTIME_HMI_PORT`:

```powershell
Get-NetTCPConnection -LocalPort 4188 -State Listen | Select-Object OwningProcess
Get-Process -Id <OwningProcess>
```

## The server refuses to start on a network address

**What you see.** **LAN mode requires UPTIME_HMI_ACCOUNTS, UPTIME_HMI_CERT and UPTIME_HMI_KEY**.

**Cause.** A server bound to anything other than `127.0.0.1` needs named accounts and HTTPS.

**Fix.** Set all three variables, or use the launcher's server mode, which sets them for you. See [Network access without the launcher](administration.md#network-access-without-the-launcher).

## The seeder refuses to run

| Cause | Fix |
| --- | --- |
| A projects server owns the folder | Stop the server, then run the seeder. |
| `hot-water` already exists | Add `--reset` (removes every project in the folder) or seed another folder with `--data`. |

## The designer cannot save

| What you see | Fix |
| --- | --- |
| **N issues** beside **Save** | Select it and fix each issue; select an issue to jump to the widget. |
| **Another panel published a different layout. Discard changes to load it. Your draft cannot overwrite it.** | Select **Discard changes**, then redo your edits on the latest layout. |
| **Save** is disabled | The station is offline, or there are no changes. |

## Data logging says the page was not opened from the app

**Cause.** Data logging runs in the UptimeHMI client app on the operator's PC, and the page was not opened from it, or the client app is closed.

**Fix.** Open **UptimeHMI** on that PC, and connect to the server on the **Client** card. Use **Data logging** in the page that opens, and keep the app running. The page shows these steps with the right server address. To log on the server PC instead, use **Logging on the server** on the same page; it needs no app. If the page reports **This page was opened by an earlier run of the client app**, select **Open screens** in the app. If the browser asks whether the page may reach apps or devices on this PC, allow it.

## User changes are lost after a restart

**Cause.** You started `uptimehmi-projects` yourself with `UPTIME_HMI_ACCOUNTS`. Changes on **Users & roles** then last only until the server restarts. Other servers save them to `data/accounts.json`, and servers set up with the launcher to `server/server.json`.

**Fix.** Copy the changes into your `UPTIME_HMI_ACCOUNTS` configuration, or remove that setting and create the users on the page.

## The Nuitka build fails with path errors

**Cause.** Windows limits paths to 260 characters by default, and Nuitka's build tree is deep.

**Fix.** Use a short temporary folder while installing the build tools:

```powershell
$env:TEMP='C:\t'; $env:TMP='C:\t'; uv pip install --cache-dir C:\t\uv nuitka ordered-set zstandard
```

See [Windows long-path workaround](../reference/packaging.md#windows-long-path-workaround) for details.

## Related

- [Getting started](getting-started.md)
- [PLC and automation](plc-and-automation.md)
- [Administration](administration.md)
- [Glossary](glossary.md)
- [Configuration reference](../reference/configuration.md)
