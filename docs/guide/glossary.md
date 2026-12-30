# Glossary

This page defines the terms used throughout the UptimeHMI documentation and user interface, in alphabetical order.

| Term | Meaning |
| --- | --- |
| Acknowledge | Record who saw an alarm occurrence and when. Acknowledging does not clear the alarm. |
| Activity log | The per-project record of writes, rejected writes, acknowledgements, publishes, sequence runs, notifications and script messages. Kept permanently and tamper-evident. |
| Admin | The role that can do everything, including managing users, enabling event scripts and editing notification settings. |
| Alarm list | A widget that shows active alarms with **Ack** and **Ack all**. |
| Alarm rule | A condition on one tag (HiHi, Hi, Lo, LoLo or an on/off state) with severity, hysteresis and delays. Also called a signal rule. |
| Allowed address | An OPC UA server URL the station may connect to: the built-in demo PLC plus the addresses an administrator allowed on **PLC connection**. |
| Binding | The link between a widget (or component parameter, layer or SVG element) and a tag. |
| Bundle | A `.uptime_hmi.json` file with a project's screen layout and OPC UA configuration, used to copy screens between projects. |
| Calculated tag | A read-only tag (ID `calc_…`) computed on the station from an expression over other tags. Shown as **Calc**. Also called a virtual tag. |
| Client app | **Client** in the UptimeHMI start window. It opens the server's screens, runs data logging and can host sequences. |
| Component | A reusable group of widgets with parameters, such as a pump faceplate. Instances update when the component changes. |
| Control room | The page of a projects server that lists its projects and how they ran in the last 24 hours, to open, design, start, stop or delete them. |
| Dialog | A page opened as a pop-up over the current page, from a button or page link. |
| Embedded page | A widget that shows another page inside the current page. |
| Engineer | The role that designs screens, maps OPC UA variables and publishes project changes. |
| Event script | A station-side script with a trigger (tag change, edge, interval or daily time), an optional condition and simple actions. Starts disabled. |
| Fingerprint | The SHA-256 identity of a server's certificate. Clients compare it on first connection and pin it afterwards. |
| Hub | The optional read-only monitor (`uptimehmi-hub`) that collects samples from standalone stations. |
| Hysteresis | The distance between an alarm's threshold and its reset point, which prevents chatter. |
| Launcher | `uptimehmi-app`, or `UptimeHMI.exe` when packaged. Runs in server or client mode. |
| Layer | A group of widgets on a page that can be hidden, locked, or shown only while an on/off tag is on. |
| Local engineer | The automatic user on a loopback server without accounts. Has engineer rights plus script enabling and notification settings. |
| Mapping | The definition that turns one OPC UA variable (NodeId, type, range) into a tag with ID `ua_…`. |
| Modbus TCP | A simple protocol for PLCs, drives and meters. Values sit at numbered addresses, without names, passwords or encryption. Tags have the ID `mb_…`. |
| Main PC | The client PC that runs a project by itself and keeps going when the server is off. |
| NodeId | The address of a variable on an OPC UA server, for example `ns=1;s=TankTemp`. |
| Off-delay, on-delay | How long an alarm condition must stay clear before the alarm ends, or hold before it raises. |
| Operator | The role that operates controls, acknowledges and shelves alarms, applies presets and runs sequences. |
| Panel | One browser tab with a live view of a project. |
| PLC mark | The **PLC** label on controls that write to a real PLC. |
| PLC write lock | The block on manual PLC writes while a client PC hosts a project's sequences and has not confirmed it is idle. |
| Preset | A set of values saved under a name: the simulator's level target and pump speed, values for writable PLC tags, or both. Loading one writes the PLC values through the normal write checks. |
| Project | An independent station on a projects server, with its own screens, PLC connection, alarms, history and settings. |
| Projects server | `uptimehmi-projects`: one server hosting many projects, each in its own worker process. |
| Publish | Save a change so that every panel of the project receives it. **Save** in the designer publishes. |
| Sequence | A project's step program (write, wait, wait until, jump if, repeat) run by the station or a paired PC. |
| Sequence host | The machine that runs a project's sequences: the server, or the project's main PC. |
| Shared tag | A read-only tag (`sh_…`) with a value from another project on the same server. |
| Shelve | Suppress an alarm rule for a limited time with a reason. A shelved rule neither raises nor notifies. |
| Simulator | The built-in simulated water transfer skid of every station (tank level, flow, temperature, pressure, pump, drain, target and speed). |
| Standalone station | `uptimehmi-station`: one station on one PC, without the pages for several projects. |
| Startup page | The first page of a project. Panels open it first and **Overview** always shows it. |
| System map | The first page of a projects server: its panels, client PCs, projects and PLCs, and how they are connected. |
| Tag | A named value that widgets, alarms, sequences, scripts and reports use: a simulator tag, an OPC UA tag (`ua_…`), a Modbus tag (`mb_…`), a shared tag (`sh_…`) or a calculated tag (`calc_…`). |
| Template | The shared frame (title, clock, page links) shown on every page that enables it. |
| Value map | A built-in table that turns numeric codes into text and colour on a reading. |
| Viewer | The read-only role. |
| Writable | A tag that accepts writes: a writable simulator tag, or an OPC UA mapping with **Allow writes from HMI**. |

## Related

- [Documentation home](../README.md)
- [Operating the HMI](operating.md)
- [Screen designer](screen-designer.md)
- [PLC and automation](plc-and-automation.md)
