# Simulated PLCs

PLCs that exist only on this PC, to try and test UptimeHMI without hardware. This package stands beside `station`, the HMI itself. It never imports `station`, and `station` uses it only to start a simulated PLC and to fill in the settings of the Modbus tank.

| Path | What it holds |
| --- | --- |
| `catalog.py` | The list of simulated PLCs. The start window and the commands show what is in it. |
| `plcs/` | The simulated PLCs, one file each: `heating.py` (OPC UA) and `tank.py` (Modbus TCP) |
| `opcua/` | What every OPC UA one shares: the server, sign-in, ranges and the `Plant` class. Also the farm of small PLCs for load checks. |
| `modbus/` | What every Modbus TCP one shares: the device with its registers |
| `cli.py` | The commands `uptimehmi-opc-demo`, `uptimehmi-modbus-demo` and `uptimehmi-opc-farm` |

## Add a simulated PLC

1. Write its behaviour in a new file in `plcs/`.

   For **OPC UA**, derive from `Plant`. List the nodes with type, start value and range, name those an operator may write, and work out the new values in `_scan`:

   ```python
   class Fan(Plant):
       NODES: ClassVar[dict[str, Spec]] = {
           "Speed": (D, 0.0, (0, 1500)),
           "SpeedSetpoint": (D, 900.0, (0, 1500)),
           **CONTROL,
       }
       WRITABLE = ("SpeedSetpoint", *CONTROL_WRITABLE)

       def _scan(self, dt: float) -> None:
           self.values["Speed"] = toward(self.values["Speed"], self.values["SpeedSetpoint"], dt, 4)
   ```

   `CONTROL` holds the nodes for [server takeover](../../docs/guide/server-and-clients.md#let-the-server-take-over).

   For **Modbus TCP**, derive from `ModbusSimulator` and change `holdings`, `inputs`, `coils` and `discretes` in `step`.

2. Add one line to `PLCS` in `catalog.py`, with a port no other one uses:

   ```python
   SimulatedPlc("fan", "Fan", "opcua", 4849, "simulators.plcs.fan:Fan"),
   ```

3. Only for OPC UA: add its address to `DEMO_ENDPOINTS` in `backend/station/opc/mapping.py`. Projects may then connect to it without an Admin allowing it and without certificates. This stays a separate step because it is a security rule of the HMI. A test reminds you.

4. Run `uv run pytest backend/tests/simulators`.

The start window then shows a row for it, and `uv run uptimehmi-opc-demo --plant fan` (or `uptimehmi-modbus-demo --device ...`) starts it.
