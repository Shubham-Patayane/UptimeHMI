"""The built-in simulator: a water transfer skid, so a new project shows moving values without a PLC."""

import math
from typing import Any

from station.core.tags import validate_write
from station.core.wire import now


class SimulatedSkid:
    """A water transfer skid with no external I/O. Every browser and sequence write
    passes through the same validation boundary."""

    def __init__(self) -> None:
        self.values: dict[str, Any] = {
            "level": 65,
            "flow": 68,
            "temperature": 23.6,
            "pressure": 3.1,
            "pump": True,
            "target": 68,
            "speed": 70,
            "drain": False,
        }
        self._elapsed = 0.0
        self.stamped = now()

    def write(self, tag_id: str, value: Any) -> None:
        validate_write(tag_id, value)
        self.values[tag_id] = value
        self.stamped = now()

    def advance(self) -> None:
        self._elapsed += 0.5
        v, t = self.values, self._elapsed
        level = v["level"]
        speed = v["speed"] if v["pump"] else 0
        # Recirculation bypasses the tank at the target. Only opening the drain lowers it.
        inlet = min(max(v["target"] - level, 0), speed / 70)
        v["level"] = _number(max(0, level + inlet - (1.5 if v["drain"] else 0)), 2)
        v["flow"] = _number(speed * (1 + 0.065 * math.sin(t / 3) + 0.018 * math.cos(t * 2)), 1)
        v["pressure"] = _number(0.2 + v["flow"] * 0.041, 2)
        v["temperature"] = _number(23 + 1.3 * math.cos(t / 16) + 0.5 * math.sin(t / 4), 1)
        self.stamped = now()


def _number(value: float, digits: int) -> int | float:
    rounded = round(value, digits)
    return int(rounded) if rounded.is_integer() else rounded
