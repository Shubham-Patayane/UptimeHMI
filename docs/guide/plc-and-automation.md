# PLC and automation

This page is for engineers. It explains how to connect a project to a PLC over OPC UA or Modbus TCP, map its values to tags, allow HMI writes, and automate with sequences, calculated tags and event scripts. It also covers running sequences on a client PC.

![Logic page with calculated tags and event scripts](../images/logic.png)

## Contents

- [How PLC data flows](#how-plc-data-flows)
- [Choose OPC UA or Modbus TCP](#choose-opc-ua-or-modbus-tcp)
- [Connect to an OPC UA server](#connect-to-an-opc-ua-server)
- [Map variables](#map-variables)
- [Allow HMI writes](#allow-hmi-writes)
- [Approve and trust a real PLC](#approve-and-trust-a-real-plc)
- [Connect over Modbus TCP](#connect-over-modbus-tcp)
- [Sequences](#sequences)
- [Calculated tags](#calculated-tags)
- [Event scripts](#event-scripts)
- [Limits](#limits)
- [Related](#related)

## How PLC data flows

- The station on the server talks to the PLCs. Browsers never do. One project can read up to 17 PLCs over OPC UA, each with its own connection, so a PLC that drops out does not take the values of the others with it. See [Connect several OPC UA PLCs](#connect-several-opc-ua-plcs).
- The station subscribes to mapped variables. Tags a panel or alarm currently needs ride a fast subscription (100 ms). The rest ride a 1 s subscription, which is enough for the 1 Hz historian. While a [data logger](data-and-reports.md#data-logging) asks for 2–10 Hz, every mapped tag rides the fast subscription. Pushed values become live readings as they arrive. A 1 s refresh still heartbeats the session (faster while a logger asks for more). Set a **Deadband** on a numeric tag to ignore changes smaller than it. If the server refuses a subscription, the station polls instead and the status says so. A mapping the server will not monitor is read on each refresh and retried until the server accepts it.
- A project can also read up to 32 Modbus TCP devices, alone or beside OPC UA. The station reads their tags once a second and connects by itself as soon as a device has tags. A device that does not answer does not hold up the others. See [Connect over Modbus TCP](#connect-over-modbus-tcp).
- OPC UA sits behind UptimeHMI's driver interface. S7 and MQTT are documented slots and are not selectable yet. S7 stays closed because the usual Python client is LGPL. MQTT stays closed until a small permissively licensed driver can cover mapping, writes and a loopback test without disturbing OPC UA and Modbus.
- Each reading carries the OPC UA status and source timestamp. A reading that is not refreshed for 3 seconds becomes unavailable (**Read overdue**). Bad or stale readings are dropped from live values, never replaced with zero or the last good value.
- After an OPC UA connection failure the station retries about every 10 seconds until you disconnect. Modbus is retried every 5 seconds.
- Every mapping is read-only until an engineer allows HMI writes on it.

Supported OPC UA data types are Boolean, signed and unsigned 8- to 64-bit integers (64-bit values within ±2^53), Float and Double. Arrays, strings and structures are not supported.

## Choose OPC UA or Modbus TCP

Open **PLC connection** in the side rail (Engineer or Admin). **How does this project reach the PLC?** offers two ways:

| Connection | Use it for | What you need |
| --- | --- | --- |
| **OPC UA** | PLCs with an OPC UA server | The PLC's address, each side accepting the other's certificate once, and a user name if the PLC asks for one. You then browse its variables. The connection is encrypted. |
| **Modbus TCP** | Simpler PLCs, drives, meters and sensors | The device's address and the register list from its manual. There is no password and no encryption. |

The list also shows how many tags each way has and whether it is connected. Choosing one only changes what the page shows; a project can use both at the same time.

## Connect to an OPC UA server

1. Open **PLC connection** and choose **OPC UA**.
2. **PLCs of this project** lists the PLCs. A new project starts with the built-in demo PLC. For your own, select **Add PLC**, enter a **Name** such as `Boiler house` and its **Address**, and select **Add to this project**. An administrator can enter any address; an engineer chooses from the addresses an administrator [allowed](#approve-and-trust-a-real-plc). The first PLC you add takes the place of the unused demo PLC.
3. Its **Settings** open. Check the certificate and the sign-in there, as described under [Approve and trust a real PLC](#approve-and-trust-a-real-plc).
4. Select **Connect**. The status line shows the session state and the last message.

**Disconnect** stops polling all PLCs of the project.

**Settings** also changes the name and the address of a PLC. With a new address the PLC keeps its name and its tags; set its sign-in again, because a password is never sent to another address by itself. Disconnect before you change the address of the first PLC in the list.

> **Note**
> After a server restart or a station crash, a project that was connected connects again by itself. After you start a project by hand, or import one, select **Connect** again.

The demo PLC needs no setup. Start it in the UptimeHMI start window (**Heating plant**), or from source with a command:

| Demo PLC | Command | Endpoint |
| --- | --- | --- |
| Heating | `uv run uptimehmi-opc-demo --plant heating` | `opc.tcp://127.0.0.1:4848/uptimehmi` |

This loopback endpoint is always approved and is the only endpoint UptimeHMI connects to without security. The demo PLC prints its writable nodes when it starts. It keeps its files under `data/opc-demo-heating`.

### Connect several OPC UA PLCs

A project can read up to 17 PLCs over OPC UA. Together they can have up to 256 tags. Each PLC has its own name, address, certificate and sign-in.

1. Select **Add PLC** and enter its name and address. If the project is connected, the new PLC connects at once and the others keep running.
2. In its **Settings**, trust its certificate and set its sign-in if it needs one.
3. Choose the PLC under **Add tags from**. **Browse nodes** and **Find all** then show that PLC, and new tags belong to it.

The list shows the state of every PLC. If one stops answering, only its tags become unavailable, the status shows for example **1 of 2 online**, and the station keeps trying to reach it. A sequence that uses tags of that PLC cannot be started until it is back. Tag lists in the screen designer and in alarms are grouped by PLC name.

To take a PLC out of the project, remove its tags first, then select **Remove from project** in its **Settings**. Disconnect first if it is the first one in the list. A project keeps at least one PLC.

## Map variables

A mapping turns one OPC UA variable into a tag (ID `ua_…`) that screens, alarms, sequences and reports can use.

1. Connect, then browse in **Browse nodes**. Start at **Objects**, open folders, and select a variable. Already-mapped variables show **Mapped**. If a folder has many children, the list may show **Partial results**; enter the NodeId manually.
2. In **Add variable**, check or enter:
   - **NodeId**, for example `ns=1;s=TankTemp`. String, numeric and GUID NodeIds up to 256 characters are supported. You can map a NodeId without being connected.
   - **Label** (up to 48 characters).
   - **Type**: **Number** or **Boolean**.
   - For numbers: **Unit** (up to 16 characters), **Minimum**, **Maximum** and **Decimals** (**Automatic** or 0–6).
3. Select **Add mapping**. The change is published to every panel.

The minimum and maximum are display metadata and, for writable tags, the allowed write range. They never scale or convert readings.

### Find all variables at once

Open a folder in **Browse nodes** and select **Find all**. UptimeHMI searches that folder and everything below it and lists every number and on/off variable. Start at **Objects** to search the whole PLC.

1. Type in the search field to narrow the list by name, folder or NodeId.
2. Tick the variables you need, or use **Select all**.
3. Select **Add tags**.

They are added as read-only tags, with the range and unit the PLC gives. Without a range in the PLC, numbers get 0–100: correct it with **Edit**. Text, lists and variables without a value are left out. A search covers up to 2000 variables and 20 seconds; on a larger PLC, open a folder first.

**Mapped tags** lists every mapping in columns: tag, NodeId, range, access and the value now, with **Edit** and **Remove**. Type in **Find a tag** to shorten the list by name, NodeId or unit. A project holds up to 256 mappings.

### Generate an operator page

Tick the mappings you want and select **Generate operator page**. **Select all** and **Clear selection** change only the tags the search shows. UptimeHMI adds a new page named **OPC UA** (or **OPC UA 2** and so on) with a gauge for each number and an indicator for each Boolean, then opens it. Existing pages are kept.

### Change or remove a mapping

UptimeHMI protects screens and sequences from broken references:

- You cannot remove a mapping, or change its type, while a widget, layer or sequence step uses it. The message names every place that uses it.
- You cannot clear **Allow writes from HMI** while a control or sequence **Write** step drives the tag.
- Changing a mapping's NodeId or the endpoint keeps the tag's ID, so screens, sequences, presets, alarms, scripts and logging go on using it, and its history continues. For a signal that has nothing to do with the old one, map a new tag instead.

## Allow HMI writes

Tick **Allow writes from HMI** on a mapping and save it. The mapping list then shows **HMI WRITES**, and the activity log records **Allowed PLC writes** or **Blocked PLC writes**. Optionally limit **Roles that may write** to Operator, Engineer or Admin. Leave every role ticked to keep the usual operator-or-higher check.

A writable mapping can be written from toggles, setpoints, sliders, dropdowns, segmented controls, steppers, number inputs, write, toggle and momentary buttons, the tag monitor, plugin widgets, sequence **Write** steps, event script **Write** actions and [presets](operating.md#presets).

A preset with PLC values goes through the same checks for every value before any is sent, so one refused value means nothing is written. Each value is then written and logged as a **PLC write** naming the preset, followed by one **Loaded preset** entry. A preset can only name mappings that allow HMI writes, with values of the right type inside their range. Saving the OPC UA configuration fails while a preset still uses a mapping you removed or made read-only; edit the preset first.

Each write is checked: role (including any per-tag write roles), writable flag, online session, a valid current reading, type, minimum and maximum, no running sequence, and an unchanged value since the panel last saw it. Writes are never queued. The station waits up to 3 seconds and reads the node back after success. Every attempt is logged as **PLC write**, **PLC write failed: …** or **PLC write rejected**. See [PLC writes and locks](operating.md#plc-writes-and-locks) for the operator view.

The PLC must also allow the write. Give the user UptimeHMI [signs in as](#sign-in-to-the-plc) (or the anonymous user) write access only on the nodes the HMI may change. The demo PLCs reject values outside their ranges (`BadOutOfRange`) and writes to read-only nodes (`BadNotWritable`).

> **Warning**
> Keep interlocks, limits and safety logic in the PLC. UptimeHMI checks ranges for convenience, not for safety.

## Approve and trust a real PLC

UptimeHMI connects only to addresses an administrator allowed, and only to a PLC whose certificate somebody checked. Both happen on **PLC connection**, under **OPC UA**. Engineers can see the settings and test a connection; an Admin (or the local engineer on a server without accounts) makes the decisions.

1. Select **Add PLC** and enter the PLC's name and address. This also allows the address. An IP address or host name is enough: UptimeHMI adds the usual port 4840. If the PLC uses another port or a path, enter it in full, for example `opc.tcp://192.168.10.50:4840/plant`.
2. In the **Settings** of the PLC, select **Test connection**. It tries this PLC once, without connecting the project, and says what is missing. The first attempt reads the PLC's certificate.
3. Under **Certificate of this PLC**, compare the fingerprint with the one shown on the PLC or in its programming software. Select **Trust this PLC** only if they match. Or select **Import certificate…** and choose the certificate file you exported from the PLC's software. If the PLC later shows a different certificate than that file, the page says so.
4. Open **This server's certificate**, select **Download this server's certificate** and load the file into the PLC's list of trusted clients. How to do that is in the PLC's manual; many PLCs also list the refused certificate and let you accept it there.
5. If the PLC asks for a user name, [set the PLC sign-in](#sign-in-to-the-plc).
6. Select **Test connection** again until it shows **The PLC answers and lets this project in.** Then select **Connect** at the top.

When the PLC gets a new certificate, repeat step 3. **Stop trusting** takes the trust back. Trust counts for the whole project: a trusted certificate is accepted at every allowed address. After you remove a PLC from the project, its address stays allowed until you remove it under **This server's certificate**. Every decision is written to the project's activity log.

Every connection except to the demo PLC uses **SignAndEncrypt** with **Basic256Sha256**, with no fallback. The PLC must offer that.

### Sign in to the PLC

Many PLCs let in only a known user. Create that user in the PLC's own software, then:

1. In the **Settings** of the PLC, select **Set PLC sign-in**. Every PLC has its own.
2. Enter the **PLC user name** and **PLC password** and select **Save PLC sign-in**. The station connects again at once.

**Change PLC sign-in** replaces it, or removes it with **Remove PLC sign-in**. The page shows the user name but never the password. This user has nothing to do with the users who sign in to UptimeHMI.

If the PLC refuses the password, the station waits 10 minutes before it tries again, because many PLCs lock a user after several wrong attempts. Saving the sign-in again tries at once.

A client PC that runs this project's sequences receives the sign-in from the server. A PC that only logs data straight from the PLC does not, so for a PLC with a password use logging through the server instead.

### Create or install certificates

Each project has its own certificate, which is what the PLC sees. It is created at the first connection to a real PLC and is valid for 10 years.

- **Create certificate** under **This server's certificate** makes it earlier, so you can load it into the PLC before the first connection.
- **Create a new certificate** replaces it, for example when the key may have leaked. Every PLC of the project must trust the new one before it connects again.
- **Install my own certificate…** uses one issued by your company: a certificate file (`.der`, `.cer`, `.crt` or `.pem`), its private key file and the key's password if it has one. It needs an RSA key of at least 2048 bits and an application URI among its alternative names.

### Without the page

A standalone station (`uptimehmi-station`) has no page for this. Approve addresses with `UPTIME_HMI_OPC_ENDPOINTS`, a comma-separated list of exact URLs, and restart the station. A PLC user name goes into `data/opc-client/logins.json` as `{"opc.tcp://…": {"name": "…", "password": "…"}}`. Its certificates are in `data/opc-client/`: give the PLC `own/certs/client_certificate.der`, and after checking the fingerprint move the PLC's certificate from `rejected/` to `trusted/certs/`. Never share `own/private/`.

On a projects server, `UPTIME_HMI_PROJECT_ENDPOINTS` still approves one extra address per project at the start, for example in a scripted installation. See [Security](../reference/security.md#opc-ua-security-and-endpoint-approval).

## Connect over Modbus TCP

> **Warning**
> Modbus has no password and no encryption. Anybody on the same network can read and write the device. Use it only on a network you trust.

### Set up the device

1. Open **PLC connection** and choose **Modbus TCP**.
2. Enter a **Device name** and the **Device address**, for example `192.168.0.10`. **Port** is almost always 502 and **Unit ID** almost always 1; the manual says if they differ.
3. Select **Test connection**. The server PC, not your panel, makes the connection. **The device answers.** means the address is right.
4. Select **Save device**.

There is no **Connect** button. The station connects as soon as a device has tags, and again after every start.

**Add device** adds the next one, up to 32 per project. Devices behind one gateway have the same address and port but different unit IDs; they share one connection. Each device shows its own state. The pencil changes a device and keeps its tags; the bin removes it together with its tags, unless a screen or a sequence still uses one.

### Add tags

Modbus devices do not describe their data, so you need the register list from the manual.

1. Enter a **Label**, the **Device** if the project has several, and the **Type**: **Number** or **On/off**.
2. Choose **Where the device keeps it** and enter the **Address**:

   | Table | In manuals | Holds | Writable |
   | --- | --- | --- | --- |
   | Holding register | 4xxxx | Numbers | Yes |
   | Input register | 3xxxx | Numbers | No |
   | Coil | 0xxxx | On/off | Yes |
   | Discrete input | 1xxxx | On/off | No |

   Addresses count from 0. Many manuals count from 1, so their register `40002` is address 1. The page shows the manual's number below the field.
3. For a number, choose the **Number format**: 16 or 32 bits, whole or decimal. A 32-bit value uses two registers.
4. If the manual gives a factor, enter it under **Multiply by**, and an offset under **Then add**. A register that holds 235 for 23.5 °C needs 0.1.
5. Set **Minimum**, **Maximum**, **Unit** and **Decimals**. Tick **Allow writes from HMI** if operators may change the value.
6. Select **Read once** to see what the device returns now. If the value makes sense, select **Add tag**.

An on/off value can also be one bit of a register.

If a 32-bit number looks like nonsense, change **32-bit numbers** from **High word first** to **Low word first** in the device's settings (the pencil). If a value is close but shifted, the address is probably one too high or too low.

**Generate operator page** makes a page with a gauge for each number and an indicator for each on/off value. Modbus tags work in screens, trends, alarms, reports, presets, sequences and server logging like other tags. Writes go through the same [checks](#allow-hmi-writes).

A tag whose address the device refuses shows the reason, and the other tags keep working.

### Try it without a device

1. In the UptimeHMI start window on the server PC, select **Start** under **Modbus tank**.
2. On **PLC connection** › **Modbus TCP**, open **What do I enter here?** and select **use the simulated tank**. This adds the tank as a device with nine tags. If the tank runs on [another PC](demo-plants.md#connect-from-another-pc), edit the device and enter that PC's address.
3. Select **Generate operator page (9)**.

### What Modbus cannot do here

- At most 32 devices and 256 tags per project.
- Modbus TCP only. A serial (RTU) device needs a Modbus TCP gateway.
- A PC logs the Modbus values it gets from the server or, on the [main PC](server-and-clients.md), from the project that runs there.

## Sequences

A sequence is a short, step-by-step program the station runs, for example a rinse cycle or a line start-up. Each project has one sequence. Open **Sequences** in the side rail.

### Edit a sequence

Engineers edit; everyone else sees the program read-only.

1. Set the sequence name in the bar at the top (up to 60 characters).
2. Select a step in **Steps** and set its fields on the right. **Add after** inserts a step; the arrow buttons move it and the bin deletes it.
3. Select **Save**. **Discard** throws away the draft. You must save or discard before you can start.

| Action | Fields | Behaviour |
| --- | --- | --- |
| **Write** | Tag, Value | Writes a writable tag. A PLC write completes before the next step starts. |
| **Wait** | Duration (seconds) | Waits 0.5–120 s in half-second steps. |
| **Wait until** | Tag, Comparison, Value, Timeout (seconds) | Waits until the condition is true; fails the run on timeout. |
| **Jump if** | Tag, Comparison, Value, Jump to | Continues at another step when the condition is true. |
| **Repeat** | Repeat from, Additional passes | Runs an earlier block again, up to 20 extra passes. |

Comparisons are `>=`, `<=`, `==`, `!=`, `>` and `<`; on/off tags offer `==` and `!=` only. Tags marked **· PLC** come from OPC UA or Modbus. The **Live** value beside the tag field helps you pick sensible thresholds.

### Import and export JSON

Select **Export JSON** to download the current sequence as `<name>.sequence.json`. Engineers can select **Import JSON** (while stopped) to load a sequence file into the draft; it is checked against the project's tags and ranges before loading, then you review the steps and select **Save**.

```json
{
  "name": "Line start-up",
  "steps": [
    { "kind": "write", "tag": "ua_SpeedSetpoint", "value": 0.5 },
    { "kind": "write", "tag": "ua_RunCommand", "value": true },
    { "kind": "until", "tag": "ua_Running", "op": "==", "value": true, "timeout": 10 },
    { "kind": "wait", "seconds": 5 },
    { "kind": "write", "tag": "ua_SpeedSetpoint", "value": 1.2 }
  ]
}
```

### Run a sequence

Operators and above select **Start** and **Stop**. The status shows the state, the current message, elapsed time and executed steps; the running step is highlighted.

- One step runs per station tick (0.5 s).
- A run stops after 500 executed steps or 10 minutes.
- While a sequence runs, manual writes from panels are disabled and the panel shows **Sequence running**.
- A run that uses PLC tags cannot start while OPC UA is offline (**This sequence uses PLC tags. Connect OPC UA first.**) or, for Modbus tags, while the device is not connected.
- A failed or rejected write, a lost PLC session or a missing reading fails the run with **Step N: …**.
- Closing the browser does not stop a run; the station keeps running it.

> **Warning**
> Stop and failure never write to the PLC. PLC outputs keep the last value the sequence wrote. Only the simulator is made safe on stop or failure (pump off, drain closed). Put the safe state in the PLC logic or in the sequence's own final steps.

A server restart does not resume a sequence.

Sequences can also run on a PC beside the machine, which keeps going when the server is off. See [Server and client PCs](server-and-clients.md).

## Calculated tags

Calculated tags (also called virtual tags, IDs `calc_…`) combine other tags into a new read-only signal, for example a temperature difference or an energy figure. Open **Logic** in the side rail; engineers edit.

1. Under **Virtual tags**, select **Add tag**.
2. Set **ID** (`calc_` followed by letters, digits or `_`; fixed after creation), **Label** and **Type** (**Number** or **On/off**).
3. For numbers, set **Unit**, **Minimum**, **Maximum** and **Decimals** (**Full precision** or 0–6).
4. Enter the **Expression**, for example `ua_SupplyTemp - ua_ReturnTemp`. The **Live preview** shows the result.
5. Select **Publish**.

Expressions use the same syntax as [widget expressions](screen-designer.md#value-maps-and-expressions), up to 300 characters. A calculated tag may read simulator tags, PLC tags, [tags of other projects](server-and-clients.md#share-tags-between-projects) and other calculated tags, but not in a cycle.

If any input is missing or of the wrong type, the result is unavailable, never zero. Calculated tags appear as **Calc** in every tag picker and in **Tag monitor**. A project holds up to 64 calculated tags.

## Event scripts

Event scripts react to tag changes, conditions or the clock, and run simple actions on the station. Open **Logic** and use the **Event scripts** section.

### Create a script

Engineers create and edit scripts. New scripts start disabled; only an admin enables them.

1. Select **Add script** and set the **Name** (up to 48 characters, unique).
2. Choose a **Trigger**:

   | Trigger | Fires |
   | --- | --- |
   | **Tag changes** | When the chosen tag changes from one valid value to another |
   | **Becomes true** | When an on/off expression changes from false to true |
   | **Becomes false** | When an on/off expression changes from true to false |
   | **Every N seconds** | Every 1–86,400 seconds |
   | **Daily at** | Once a day at the given station time |

3. Optionally enter **Only when**, an expression that must be true when the trigger fires, for example `!drain`.
4. Add actions:

   | Action | Does |
   | --- | --- |
   | **Write** | Writes the result of an expression to a writable tag |
   | **Delay** | Waits 1–60,000 ms |
   | **Log** | Adds a message (up to 120 characters) to the activity log |
   | **If** | Runs the **Then** or **Else** actions depending on an expression; nests up to 3 levels |

5. Select **Publish**.

### Enable and monitor

Admins tick the box under **State** to enable a script, and can select **Run now**, which runs the actions once, ignoring trigger and condition. Each script shows its status: **Running**, **Ok**, **Failed**, **Skipped** or **Cancelled**, the last run, the number of runs and the next run.

- A script runs at most once at a time. A trigger that fires during a run is skipped, never queued.
- Changing, disabling or removing a script cancels its active run.
- Script writes follow the sequence rules: writable tags only, never while a sequence runs or a client PC locks PLC writes. Each attempt appears in the activity log as `script:<name>`.

## Limits

| Item | Limit |
| --- | --- |
| OPC UA mappings per project | 256 |
| NodeId | 256 characters |
| Browse results per folder | 100 |
| Modbus | One device per project, 256 tags |
| Sequence steps | 64 |
| Executed steps per run | 500 |
| Run duration | 10 minutes |
| Wait and timeout | 0.5–120 s |
| Repeat passes | 20 |
| Calculated tags | 64 |
| Tags shared with other projects, taken from them | 256, 64 |
| Event scripts | 32, each with up to 16 actions |
| Expression (calculated tags, scripts) | 300 characters |

## Related

- [Server and client PCs](server-and-clients.md)
- [Demo plant](demo-plants.md)
- [Alarms and notifications](alarms-and-notifications.md)
- [Administration](administration.md)
- [Security reference](../reference/security.md)
- [Configuration reference](../reference/configuration.md)
