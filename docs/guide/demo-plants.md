# Demo plant

UptimeHMI ships with one ready-made demo project for the projects server: a hot water and heat pump plant, wired to its own simulated PLC. This page lists every PLC node, the PLC's behaviour, and the screens, alarms, calculated tags, scripts, sequences and reports the seeder creates, with a short "Try it" tour.

## Contents

- [Overview](#overview)
- [Set up the demo](#set-up-the-demo)
- [What the seeder creates](#what-the-seeder-creates)
- [Hot water and heat pump](#hot-water-and-heat-pump)
- [Modbus tank](#modbus-tank)
- [Reseed the demo](#reseed-the-demo)
- [Related](#related)

## Overview

| Project ID | Name | Demo PLC | Endpoint |
| --- | --- | --- | --- |
| `hot-water` | Hot water & heat pump | `uv run uptimehmi-opc-demo --plant heating` | `opc.tcp://127.0.0.1:4848/uptimehmi` |

By default the simulated PLC answers this PC only: always approved and without security. You need no certificates and no `UPTIME_HMI_PROJECT_ENDPOINTS` setting. To use it like a real PLC on the network, see [Connect from another PC](#connect-from-another-pc).

## Set up the demo

A new installation already has this project: on its very first start the server adds it, stopped. Start with step 3. If you delete it, it does not come back by itself; steps 1 and 2 bring it back.

1. Stop the projects server. The seeder refuses to run while a server owns the projects folder.
2. Seed the project:

   ```powershell
   uv run --no-sync python -m station.plant_demo --reset
   ```

   To seed another folder, add `--data`, for example `--data D:\hmi\projects`.

   > **Warning**
   > `--reset` deletes **every** project in the folder: folders, databases, history and OPC UA identities. Without `--reset`, the seeder adds the project and refuses if its ID already exists.

3. Start the simulated PLC, with **Heating plant** in the UptimeHMI start window or in its own terminal:

   ```powershell
   uv run uptimehmi-opc-demo --plant heating
   ```

4. Start the server with `uv run uptimehmi-projects` and open `http://127.0.0.1:4188/projects`.
5. Start the project, then open **PLC connection** and select **Connect**. A project start never connects by itself.

## What the seeder creates

- The seeder creates the project the way **New project** does, then publishes the plant through the same validation as a save from a panel. The activity log shows `plant-demo` publishing it and allowing writes on each writable node.
- Every widget, alarm, report, calculated tag, script and sequence step uses PLC tags (`ua_…`) or calculated tags (`calc_…`), never the built-in simulator tags. The plant has three presets of PLC values only; they set no simulator target or speed.
- Every node is mapped as `ns=1;s=<Node>` with the tag ID `ua_<Node>`.
- The PLC also has `HmiOwner`, `HmiClientBeat`, `HmiServerBeat` and `HmiStep`. They are not mapped; use them to try [server takeover](server-and-clients.md#let-the-server-take-over).
- Every page is 1280×800 and uses a shared template. The P&ID pages (**Overview**) and **Alarms** use **Fit screen**; **Dashboard**, **Controls** and **Trends** use **Reflow**, so on a tablet or phone they restack into columns ([Responsive pages](screen-designer.md#responsive-pages)). The template holds the plant name and a 24-hour clock on top, `PLC <endpoint>` at the bottom. The page tabs switch pages; the drawings carry no page links.
- The screens are in English and start without [translations](screen-designer.md#translations). Open **Designer** › **Translations** to add a language.
- Event scripts are seeded **disabled**. An admin, or the local user on a loopback server without accounts, enables them on **Logic**.

## Hot water and heat pump

![Hot water plant overview](../images/hot-water-overview.png)

A heat pump charges a 200 L buffer tank. A circulation pump drives a heating loop, an immersion heater can boost the tank and a make-up valve tops it up. Tap water draws follow a daily profile with morning and evening peaks, plus random showers.

### PLC nodes

| Node | Type | Unit | Range | HMI writes |
| --- | --- | --- | --- | --- |
| `TankTemp` | number | °C | 10–90 | no |
| `TankLevel` | number | % | 0–100 | no |
| `SupplyTemp`, `ReturnTemp` | number | °C | 10–90 | no |
| `LoopFlow` | number | L/min | 0–40 | no |
| `TapDemand` | number | L/min | 0–20 | no |
| `OutdoorTemp` | number | °C | −15–35 | no |
| `HeatPumpPower` | number | kW | 0–12 | no |
| `Cop` | number | | 0–6 | no |
| `HeatPumpRunning`, `CircPumpRunning`, `ImmersionOn`, `MakeupValveOpen`, `LowLevel`, `OverTemp` | Boolean | | | no |
| `TempSetpoint` | number | °C | 35–65 (default 50) | yes |
| `Hysteresis` | number | K | 1–10 (default 4) | yes |
| `CircPumpSpeed` | number | % | 0–100 (default 60) | yes |
| `HeatPumpEnable`, `CircPumpCmd`, `AutoMakeup` | Boolean | | default on | yes |
| `ImmersionEnable` | Boolean | | default off | yes |

### PLC behaviour

- **Heat pump:** runs when enabled and the tank falls to the setpoint minus the hysteresis; stops at the setpoint, when disabled, or on over-temperature. Its output (3–12 kW) depends on the outdoor temperature and ramps up and down softly. COP falls as the tank gets hotter and rises with outdoor temperature.
- **Over-temperature:** `OverTemp` is on above 75 °C and stops both heaters.
- **Low level:** `LowLevel` is on below 20 %. It stops the immersion heater and the circulation pump (dry-run protection).
- **Make-up valve:** with `AutoMakeup` on, opens below 85 % and closes at 95 %. With `AutoMakeup` off, it stays closed.
- **Immersion heater:** with `ImmersionEnable` on, heats below 63 °C and stops at 65 °C.
- **Circulation:** with `CircPumpCmd` on, the loop flow settles at 0.4 × `CircPumpSpeed` L/min (24 L/min at 60 %).
- **Time base:** one simulated day of weather and tap use lasts 10 minutes.

### Calculated tags

| Tag | Expression | Unit |
| --- | --- | --- |
| `calc_loop_dt` | `ua_SupplyTemp - ua_ReturnTemp` | K |
| `calc_heat_kw` | `ua_HeatPumpPower` | kW |
| `calc_elec_kw` | `ua_Cop > 0 ? ua_HeatPumpPower / ua_Cop : 0` | kW |
| `calc_tank_kwh` | `200 * 4.186 * (ua_TankTemp - 10) / 3600` (energy stored above 10 °C) | kWh |

### Screens

- **Overview:** a P&ID of the heating circuit with two closed loops. The heat pump charges the top of the buffer tank and takes its return from the bottom; the circulation pump draws from the tank, feeds the heating loop, and the return pipe leads back into the tank. Tank level turns amber at 25 % or less and blinks red at 15 % or less. Pipes animate while the heat pump runs or the loop flows. LEDs under the drawing show the immersion heater, make-up valve, low level and over-temperature. Stat cards show tank, supply and return temperatures, loop flow, stored energy and loop ΔT; tank temperature turns amber below 40 °C or at 65 °C and above and blinks red at 75 °C and above, and return temperature blinks amber below 35 °C. On the right are a COP radial gauge (red below 2, amber below 3), heat output, electrical input, outdoor temperature and tap demand. Tank temperature, loop flow and heat output draw a five-minute sparkline.
- **Dashboard:** a showcase of the dashboard looks. At the top, a **Today** row of stat tiles shows tank level, COP, loop flow and outdoor temperature. Below it are a buffer tank panel, with a tank drawing and a COP gauge beside compact rows for tank level, heat output, pump speed and stored energy, and a heat pump panel with a large **Hot water** title, a **Heating** / **Idle** status pill, a **Setpoint** stepper (1 °C steps), a **Preset** picker that asks before loading, and four buttons: a filled **Boost 60 °C** and an outline **Eco 45 °C** that write the setpoint, and toggles for the **Heat pump** and the **Circulation pump**. A slider sets the pump speed. At the bottom are a bar chart of the supply, tank and return temperatures, a status panel with four lamps, a supply and return panel with loop ΔT and electrical input, and the list of active alarms.
- **Controls:** compact rows for every writable node in a heat pump and tank panel (enable, tank setpoint, a hysteresis stepper in 0.5 K steps, immersion enable, automatic make-up) and a circulation panel (pump command, speed slider, a **Speed preset** segmented control for Off, 40, 60, 80 and 100 %, loop flow and return readings). Setpoints and steppers include the touch keypad. A feedback panel repeats the run states and shows tank temperature, level, supply and COP.
- **Trends:** tank temperature and loop flow (15 min), return temperature and heat pump output (60 min).
- **Alarms:** an alarm list of active alarms.

![Dashboard of the demo plant](../images/hot-water-dashboard.png)

![Hot water plant controls](../images/hot-water-controls.png)

### Alarms

| Rule | Condition | Severity |
| --- | --- | --- |
| Tank temperature HiHi | `TankTemp` ≥ 75 °C (reset 72) | critical, notifies |
| Tank temperature high | `TankTemp` ≥ 65 °C (reset 62) | warning |
| Tank temperature low | `TankTemp` ≤ 40 °C (reset 42) for 2 min | info |
| Tank level LoLo | `TankLevel` ≤ 15 % (reset 20) | critical |
| Tank level low | `TankLevel` ≤ 25 % (reset 30) | warning |
| Low level switch tripped | `LowLevel` on | critical |
| Over-temperature switch tripped | `OverTemp` on | critical |
| Return low (legionella risk) | `ReturnTemp` ≤ 35 °C (reset 37) for 60 s | warning |

### Logic

| Item | Definition |
| --- | --- |
| Script **Legionella boost** | Daily at 02:00: logs, sets `ImmersionEnable` on, waits 60 s, sets it off and logs again. |
| Script **Loop cold** | When `ua_ReturnTemp < 40` becomes true: sets `CircPumpSpeed` to 100 % and logs. |
| Sequence **Circulation flush** | Switches the circulation pump on at 100 %, waits up to 30 s for at least 10 L/min, runs for 60 s, then returns to 60 %. |

### Presets

| Preset | `TempSetpoint` | `Hysteresis` | `CircPumpSpeed` | `ImmersionEnable` |
| --- | --- | --- | --- | --- |
| **Eco** | 45 °C | 6 K | 40 % | off |
| **Comfort** | 55 °C | 4 K | 60 % | off |
| **Legionella boost** | 65 °C | 2 K | 80 % | on |

### Report

**Daily energy & temperatures** covers the previous 24 hours, daily at 06:00, with tag statistics, alarms and trend sparklines for `TankTemp`, `SupplyTemp`, `ReturnTemp`, `HeatPumpPower` and `Cop`. The latest 14 runs are kept.

### Try it

1. On **Controls**, lower **Tank setpoint** to 40 °C with the touch keypad. Watch the heat pump stop on **Overview**.
2. Raise it to 60 °C. Once the tank is at least 4 K (the hysteresis) below the setpoint, the heat pump starts and **Heat output** climbs.
3. Switch the circulation pump command off. Loop flow falls to zero, and after a while the return temperature drops and **Return low (legionella risk)** raises. Acknowledge it on **Alarms**, then switch the pump back on.
4. Open **Sequences** and start **Circulation flush**. Watch the steps advance while the loop flow rises.
5. Open **Trends**, add **Tank temperature** and **Heat output**, tick **Normalise 0–100%** and drag to zoom.
6. Open **Reports**, select **Daily energy & temperatures** and **Run now** with **Last 8 h shift** to preview a report.
7. On **Dashboard**, pick **Eco** in the preset picker, select **Load** and confirm. The setpoint, hysteresis and pump speed change together, and **Activity log** shows one **PLC write** per value followed by **Loaded preset**.

## Modbus tank

A second simulated device speaks Modbus TCP, to try that connection without hardware. No project is prepared for it; the page adds its tags for you.

1. Start **Modbus tank** in the UptimeHMI start window, or run `uv run uptimehmi-modbus-demo`. It listens on `127.0.0.1`, port 5020, unit 1.
2. In any project, open **PLC connection** and choose **Modbus TCP**.
3. Under **What do I enter here?**, select **use the simulated tank**, then **Generate operator page (9)**.

| Tag | Table and address | Format | HMI writes |
| --- | --- | --- | --- |
| Tank level | input 0 | uint16 | no |
| Tank temperature | input 1–2 | float32 | no |
| Heating | input 3, bit 0 | on/off | no |
| Litres pumped | input 4–5 | uint32 | no |
| Heater setpoint | holding 0 | uint16 | yes, 0–90 °C |
| Pump speed | holding 1 | uint16 | yes, 0–100 % |
| Pump | coil 0 | on/off | yes |
| Drain valve | coil 1 | on/off | yes |
| Level low | discrete 0 | on/off | no |

## Connect from another PC

One PC can play the PLC while another runs the server. This is also the best rehearsal for a real PLC: the steps are the same.

On the PC that plays the PLC:

1. Open the **UptimeHMI** start window. Under **Heating plant**, change **Only this PC** to **Other PCs**. You can change this only while the PLC is stopped.
2. Tick **Ask for a user name** if you want to try that too. The name and the password are shown below it.
3. Select **Start**. It shows the address and the PLC's certificate fingerprint. If Windows asks, allow access on private networks.

On the server, as an admin:

1. Open **PLC connection** in a project, select **Add PLC**, enter a name and the address from the card, and select **Add to this project**. In its settings, set the PLC sign-in if the PLC asks for one.
2. Select **Test connection**.
3. Compare the PLC's fingerprint with the one on its card and select **Trust this PLC**. Then select **Connect**.

Back on the PC that plays the PLC, the server now appears as **Wants to connect**. Compare the fingerprint with the one under **This server's certificate** and select **Trust**. The connection comes up within about 10 seconds.

**Modbus tank** works the same way without certificates and sign-in, because Modbus has neither. On the server, use the simulated tank, then edit the device and enter the other PC's address.

From source, the same is `uv run uptimehmi-opc-demo --secure --host 192.168.0.20 --login hmi:secret` and `uv run uptimehmi-modbus-demo --host 192.168.0.20`.

## Reseed the demo

Run the seeder again with `--reset` whenever you want a clean demo. Stop the server first. Projects you created yourself in the same folder are removed too, so export them first (**Project** → **Export JSON**) or seed a separate folder with `--data`.

## Related

- [Getting started](getting-started.md)
- [PLC and automation](plc-and-automation.md)
- [Alarms and notifications](alarms-and-notifications.md)
- [Development reference](../reference/development.md#demo-plant-for-development)
