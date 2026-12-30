"""A small tank with a pump, a heater and a drain, behind Modbus TCP."""

import struct
from typing import Any

from simulators.catalog import speaking
from simulators.modbus.device import ModbusSimulator


class Tank(ModbusSimulator):
    """
    holding 0      setpoint of the heater, 0.1 °C        coil 0      pump on
    holding 1      pump speed, %                         coil 1      drain open
    input 0        level, 0.1 %                          discrete 0  level low
    input 1-2      temperature, 32-bit decimal, °C       input 3     status word, bit 0 heating
    input 4-5      litres pumped, 32-bit whole number
    """

    def __init__(self, port: int = 0, host: str = "127.0.0.1") -> None:
        super().__init__(port, host)
        self.level, self.temperature, self.pumped = 40.0, 21.0, 0.0
        self.holdings[0], self.holdings[1] = 450, 60
        self.coils[0] = True
        self._show()

    def step(self, seconds: float) -> None:
        flow = min(self.holdings[1], 100) / 60 if self.coils[0] and self.level < 95 else 0.0
        self.pumped += flow * 5 * seconds
        drain = 1.4 if self.coils[1] else 0.25
        self.level = max(0.0, min(100.0, self.level + (flow - drain) * seconds))
        wanted = self.holdings[0] / 10
        heating = self.level > 10 and self.temperature < wanted
        self.temperature += ((0.6 if heating else 0) - (self.temperature - 18) / 200) * seconds
        self.inputs[3] = int(heating)
        self._show()

    def _show(self) -> None:
        self.inputs[0] = round(self.level * 10)
        self.inputs[1:3] = struct.unpack(">2H", struct.pack(">f", self.temperature))
        self.inputs[4:6] = struct.unpack(">2H", struct.pack(">I", int(self.pumped)))
        self.discretes[0] = self.level < 20


def demo_tags() -> list[dict[str, Any]]:
    """Tags that fit the simulated tank, for the button that adds them."""

    def number(key: str, label: str, unit: str, high: float, table: str, address: int, **more):
        return {
            "id": f"mb_demo_{key}",
            "label": label,
            "type": "number",
            "unit": unit,
            "min": 0,
            "max": high,
            "table": table,
            "address": address,
            **more,
        }

    def switch(key: str, label: str, table: str, address: int, **more):
        return {
            "id": f"mb_demo_{key}",
            "label": label,
            "type": "boolean",
            "unit": "",
            "min": 0,
            "max": 1,
            "table": table,
            "address": address,
            **more,
        }

    return [
        number("level", "Tank level", "%", 100, "input", 0, scale=0.1),
        number(
            "temperature", "Tank temperature", "°C", 100, "input", 1, format="float32", decimals=1
        ),
        number("pumped", "Litres pumped", "L", 1_000_000, "input", 4, format="uint32"),
        number("setpoint", "Heater setpoint", "°C", 90, "holding", 0, scale=0.1, writable=True),
        number("speed", "Pump speed", "%", 100, "holding", 1, writable=True),
        switch("pump", "Pump", "coil", 0, writable=True),
        switch("drain", "Drain valve", "coil", 1, writable=True),
        switch("low", "Level low", "discrete", 0),
        switch("heating", "Heating", "input", 3, bit=0),
    ]


def demo_settings() -> dict[str, Any]:
    """The Modbus settings of a project that uses the simulated tank."""
    port = speaking("modbus")["modbus"].port
    device = {"id": "tank", "name": "Simulated tank", "host": "127.0.0.1", "port": port}
    return {"devices": [device], "tags": [{**tag, "device": "tank"} for tag in demo_tags()]}
