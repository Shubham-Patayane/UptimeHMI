"""The list of simulated PLCs. The start window, the commands and the tests all read it."""

from dataclasses import dataclass
from importlib import import_module
from typing import Any, Literal


@dataclass(frozen=True)
class SimulatedPlc:
    # Also names its saved settings, its log and its data folder, so it must stay the same.
    name: str
    title: str
    protocol: Literal["opcua", "modbus"]
    port: int
    # "module:Class", loaded when the PLC starts: the start window only needs the lines above.
    model: str

    def load(self) -> Any:
        module, _, item = self.model.partition(":")
        return getattr(import_module(module), item)

    def address(self, host: str = "127.0.0.1") -> str:
        if self.protocol == "modbus":
            return f"{host}, port {self.port}"
        return f"opc.tcp://{host}:{self.port}/uptimehmi"


PLCS = (
    SimulatedPlc("heating", "Heating plant", "opcua", 4848, "simulators.plcs.heating:Heating"),
    # Port 5020, because the usual 502 needs special rights on some systems.
    SimulatedPlc("modbus", "Modbus tank", "modbus", 5020, "simulators.plcs.tank:Tank"),
)


def speaking(protocol: str) -> dict[str, SimulatedPlc]:
    """The simulated PLCs of one protocol, by name."""
    return {plc.name: plc for plc in PLCS if plc.protocol == protocol}
