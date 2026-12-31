# Server and client PCs

A server supervises your projects. Beside a machine, a client PC can do the work of one project by itself: read the PLC, run sequences and scripts, raise alarms and log data. The two keep each other up to date, and when one of them is off, the other carries on. This page also shows how projects on one server share tags.

## Contents

- [Who does what](#who-does-what)
- [Set up the main PC](#set-up-the-main-pc)
- [When the server is off](#when-the-server-is-off)
- [Sequences on the main PC](#sequences-on-the-main-pc)
- [Let the server take over](#let-the-server-take-over)
- [Share tags between projects](#share-tags-between-projects)
- [Related](#related)

## Who does what

The machines in this picture are examples. Two of them have a main PC.

![Control room PCs, a tablet and a phone connect to the server. The server connects to the PLC of every machine over OPC UA or Modbus TCP. Where a machine has a main PC beside it, that PC stays in step with the server and also has its own link to the PLC.](../images/architecture.png)

For one machine with a main PC:

```mermaid
flowchart LR
  Server["Server: all projects, settings, history"]
  PC["Main PC: runs one project beside the machine"]
  PLC["PLC"]
  Server <-->|"settings, alarms, data"| PC
  PC <-->|"reads and writes"| PLC
  Server <-->|"reads, and takes over when the PC is off"| PLC
```

| | No main PC | With a main PC | Main PC off | Server off |
| --- | --- | --- | --- | --- |
| Sequences, event scripts | Server | Main PC | Server, once it [takes over](#let-the-server-take-over) | Main PC |
| Alarms, calculated tags, history | Server | Both | Server | Main PC; the server fills in its gap later |
| [Data logging to files](data-and-reports.md#data-logging) | Where you turned it on | Where you turned it on | Server, [in place of the PC](data-and-reports.md#when-a-pc-stops-logging) | Main PC |
| Screens | Server | Server | Server | Main PC, on that PC only |
| Changing the project | Server | Server | Server | Not possible |
| Email, webhooks, scheduled reports | Server | Server | Server | Not sent |

The **System map** of the server shows all of it at a glance: the PCs and panels, the server, its projects and their PLCs.

![System map with a client PC, the server, two projects and their PLCs](../images/system-map.png)

A project has one main PC at most. Other client PCs can show its screens, but do not keep running without the server.

## Set up the main PC

You need the Engineer or Admin role.

1. On the PC beside the machine, open **UptimeHMI**, connect to the server on the **Client** card and keep that window open or minimised.
2. In the screens that open, open the project and select **Set up the main PC** in the bar at the top, or open **Sequences**.
3. Select **Make this PC the main PC (…)**.
4. Make the PLC trust the PC, which has its own certificate. After its first connection attempt, select **Save PLC certificate…** on the **Client** card and load that file into the PLC's list of trusted clients. The PC accepts the PLC certificates you trusted on the server, and only addresses allowed for the project there. Modbus devices need no such step.

![Sequences page with the main PC card](../images/main-pc.png)

The card shows **Runs on · …**, the PC's connections and what still stands in the way. To change it later, choose another PC, or **None, the server runs the project**, under **Main PC** and select **Change**. A change away from a PC waits until that PC reports that no run is active (**Moving to …**).

The PC opens its own connections to the PLC, besides the one from the server. Check that your PLC allows that many sessions.

## When the server is off

After about 5 seconds without the server, the page on the main PC moves to that PC's own screens and says **The server is off. This PC carries on.** While an engineer has a page open that may hold unsaved changes, the page stays and offers **Continue on this PC** instead.

![The main PC carries on while the server is off](../images/server-off.png)

On these screens you can watch, acknowledge alarms, write tags and run sequences. Some things are different:

- Settings cannot be changed, and everybody works as an operator at most. **Data logging** is hidden, but logging goes on.
- They open on that PC only, not from other PCs or phones.
- Only people who used the project on this PC within its last 50 users can sign in there. For them the PC keeps a check value of the password, never the password itself. A page that moves over stays signed in for up to 8 hours.
- Tags from other projects show **Server not reached**.
- Shelving an alarm there ends when the server is back.

When the server answers again, the page offers **Go back to the server**. The PC then sends what the server missed: samples and alarms of up to 30 days, acknowledgements, and the activity log.

If the PC itself restarts while the server is off, open **UptimeHMI** as always and select **Connect**. It opens this PC's own screens when the server does not answer.

## Sequences on the main PC

- Sequences may use OPC UA and Modbus tags. The built-in simulator is not shared: the server and the PC each have their own, so a sequence on the PC cannot use simulator tags.
- Runs start only on the PC, from the page its client app opened. **Stop** works there and from any panel while the PC is connected. On the PC itself it does not wait for the server, once the PC has confirmed the operator.
- **Stop sequences** on the **Client** card stops runs without signing in. Closing the UptimeHMI window stops its runs, minimising it does not.
- Manual PLC writes from all panels are blocked unless the PC reported, within the last 5 seconds, that no run is active. If the PC is offline or silent, writes stay blocked with a message that it has not confirmed it is idle.
- The PC journals starts, stops, failures and PLC writes locally and uploads them to the project's activity log when the server answers.

Without server takeover, writes stay blocked for as long as a host PC is lost. Restore the PC, or its client data folder on a replacement PC, so it can confirm it is idle.

## Let the server take over

When the PC that runs the sequences dies, the server can take control of the PLC until the PC is back. A broken network cable looks the same to the server as a dead PC, so the server never decides this alone: the PLC does. The PLC hears both sides and lets only one of them be in control.

> This is not a safety function. Emergency stops, guards and safe states belong in the PLC and its safety hardware.

### What happens

1. While the client PC is alive, it is in control and the server only watches.
2. The PC dies. After 5 seconds without its heartbeat, the PLC puts the server in control. On the simulated PLC this takes about 8 to 10 seconds in total.
3. PLC writes and **Start** work again from every panel. If a sequence was interrupted, every page says so, and **Sequences** offers **Continue from step …** and **Give up this run**. Nothing moves until an operator chooses.
4. When the PC is back, every page says **The client PC is back online**, and an operator selects **Give control back**. That waits for a sequence that runs on the server, or for an interrupted one that needs a decision.

If only the cable between the PC and the server breaks, the PC still reaches the PLC. It stays in control and its sequence carries on.

### Set it up

1. Add the four variables and the function block below to the PLC program. The simulated PLC has them already: `HmiOwner`, `HmiClientBeat`, `HmiServerBeat` and `HmiStep`.
2. On **PLC connection**, map the four OPC UA variables as numeric tags. Select **Allow writes from HMI** for all of them except the one that says who is in control.
3. On **Sequences**, open **Server takeover**, choose the four tags. Under **When the client PC is back**, keep **An operator gives control back** or choose **It takes over again by itself**. Select **Save takeover**.
4. [Set up the main PC](#set-up-the-main-pc), and let it connect to the server once so it receives the setting.
5. Test it on your machine in a safe state: start a sequence, switch off the PC and watch what happens.

| Variable | Written by | Meaning |
| --- | --- | --- |
| `HmiOwner` | PLC | Who is in control: 0 nobody, 1 the server, 2 the client PC. |
| `HmiClientBeat` | Client PC | Changes about once a second while the PC wants control; 0 lets go. Range 0–30000. |
| `HmiServerBeat` | Server | The same for the server. |
| `HmiStep` | Whoever is in control | The step being run, 0 when none is. Range 0–64. |

Example in Structured Text. Call it in every PLC cycle, from one place:

```iecst
FUNCTION_BLOCK HmiReferee
VAR_INPUT
    ClientBeat : DINT;
    ServerBeat : DINT;
END_VAR
VAR_IN_OUT
    Owner : DINT;            (* 0 nobody, 1 server, 2 client PC *)
END_VAR
VAR
    lastClient, lastServer : DINT;
    clientSilent, serverSilent : TON;
    clientLive, serverLive : BOOL;
    clientSeen, serverSeen, started : BOOL;
END_VAR

(* A number left over from before the PLC started is not a heartbeat. *)
IF NOT started THEN
    lastClient := ClientBeat;
    lastServer := ServerBeat;
    Owner := 0;
    started := TRUE;
END_IF;

clientSeen := clientSeen OR (ClientBeat <> lastClient);
serverSeen := serverSeen OR (ServerBeat <> lastServer);
clientSilent(IN := ClientBeat = lastClient, PT := T#5S);
serverSilent(IN := ServerBeat = lastServer, PT := T#5S);
lastClient := ClientBeat;
lastServer := ServerBeat;

clientLive := clientSeen AND ClientBeat <> 0 AND NOT clientSilent.Q;
serverLive := serverSeen AND ServerBeat <> 0 AND NOT serverSilent.Q;

(* Whoever is in control keeps it until its heartbeat stops. *)
IF (Owner = 2 AND NOT clientLive) OR (Owner = 1 AND NOT serverLive) THEN
    Owner := 0;
ELSIF Owner = 0 THEN
    IF clientLive THEN
        Owner := 2;
    ELSIF serverLive THEN
        Owner := 1;
    END_IF;
END_IF;
END_FUNCTION_BLOCK
```

This example has not been run on a real PLC. Check it with your PLC's own tools. Keep the 5 seconds: each side stops writing at the latest 2.5 seconds after the PLC last confirmed it, and the difference is the safety margin. The PLC can also use `Owner = 0` to bring the machine to a safe state while nobody is in control.

### Continue by itself

Set **An interrupted sequence** to **Continues on the server by itself** only for machines that may move again without anyone looking. The server still waits for an operator when the sequence was changed since it started, contains a repeat step, when the server had no contact with the PC shortly before it died, when the PC last reported that the run had ended, or when the person who started the run may no longer operate.

### Limits

- The interrupted step starts again from its beginning. A write is written again, and a wait counts its full time again.
- After **Continue**, repeat steps may run a round more or fewer than planned.
- If the sequence was changed since it started, it cannot be continued. Give it up and start it again.
- A write that is already on its way through the network when control changes can still arrive. If that matters, let the PLC check `HmiOwner` before it acts on commands.
- A sequence on the PC starts only once the PLC has stored the running step. If the PLC refuses that value, the start is refused with a message, and nothing moves.
- A PC that restarts within a few seconds keeps control. Its interrupted sequence is then not offered.
- While the PC is only silent, and not replaced by the server, event scripts and PLC writes on the server wait too.
- Both sides must reach the PLC, and the server needs the PLC's trust as well.
- The four tags are reserved: sequences, presets, scripts and manual writes cannot use them.

## Share tags between projects

Projects on one server can show and use each other's values, for example one line that waits for the tank level of another. Each project decides what it gives away, and nobody can write another project's PLC.

You need the Engineer or Admin role. Open **PLC connection** and choose **Other projects**.

1. In the project that has the tag, under **Shared by this project**, add the tag and choose **All projects on this server** or **Only the projects I choose**.
2. In the project that needs it, under **From other projects**, add the offered tag. It gets an ID that starts with `sh_`.

A shared tag works like any other read-only tag: on widgets, in alarms, calculated tags, event scripts, reports and data logging. To react to it, use a condition in a script, such as `sh_level > 80`, that writes a tag of your own project.

- Values arrive about once a second.
- When the other project is stopped, its PLC is offline or it no longer shares the tag, the value becomes unavailable, never an old number. **Tag monitor** says why.
- Sequences cannot use shared tags. Let an event script copy the value into a PLC tag of your own first.
- Do not build interlocks that protect people or machines on shared tags. Wire those between the PLCs.
- A project shares up to 256 tags and takes up to 64.

## Related

- [PLC and automation](plc-and-automation.md)
- [Data and reports](data-and-reports.md)
- [Administration](administration.md)
- [Troubleshooting](troubleshooting.md)
