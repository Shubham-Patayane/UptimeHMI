"""PLC tags and a link without a network, for tests that write to a PLC."""

from station.core import wire
from station.opc import OpcLink

SETPOINT = {
    "id": "ua_setpoint",
    "label": "Setpoint",
    "type": "number",
    "unit": "°C",
    "min": 0,
    "max": 100,
    "node": "ns=1;s=TempSetpoint",
    "writable": True,
}


COMMAND = {
    "id": "ua_command",
    "label": "Heat pump enable",
    "type": "boolean",
    "unit": "",
    "min": 0,
    "max": 1,
    "node": "ns=1;s=HeatPumpEnable",
    "writable": True,
}


TANK = {
    "id": "ua_tank",
    "label": "Tank temperature",
    "type": "number",
    "unit": "°C",
    "min": 0,
    "max": 100,
    "node": "ns=1;s=TankTemp",
    "writable": False,
}


class FakeLink(OpcLink):
    """An online session without a network: readings are set by the test and writes are recorded."""

    def __init__(self) -> None:
        super().__init__()
        self.sample: dict = {}
        self.simulated = {"state": "online", "faults": {}, "lastRead": wire.now(), "message": ""}
        self.writes: list = []
        self.failure: Exception | None = None

    @property
    def status(self):
        return self.simulated

    @property
    def values(self):
        return self.sample

    def tick(self) -> None:
        pass

    async def write(self, tag_id, value):
        if self.failure:
            raise self.failure
        self.writes.append((tag_id, value))
        self.sample[tag_id] = value
        return value
