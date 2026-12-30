"""What every simulated plant has: its nodes, its clock and the rule for who may write it."""

import random
from typing import Any, ClassVar

from asyncua import ua

# Faster than the fastest logging rate (10 Hz), so every logged reading can be new.
TICK = 0.05

D, B, I32 = ua.VariantType.Double, ua.VariantType.Boolean, ua.VariantType.Int32

Spec = tuple[ua.VariantType, Any, tuple[float, float] | None]


# Who may write this PLC, see station/sequences/control.py. `HmiOwner` is the PLC's own answer.
CONTROL: dict[str, Spec] = {
    "HmiOwner": (I32, 0, None),
    "HmiServerBeat": (I32, 0, (0, 30000)),
    "HmiClientBeat": (I32, 0, (0, 30000)),
    "HmiStep": (I32, 0, (0, 64)),
}

CONTROL_WRITABLE = ("HmiServerBeat", "HmiClientBeat", "HmiStep")

CONTROL_TIMEOUT = 5.0


def clamp(value: float, low: float, high: float) -> float:
    return min(max(value, low), high)


def toward(value: float, target: float, dt: float, tau: float) -> float:
    """First-order lag: `value` closes on `target` with time constant `tau` seconds."""
    return value + (target - value) * min(1.0, dt / tau)


class Plant:
    NODES: ClassVar[dict[str, Spec]]
    WRITABLE: ClassVar[tuple[str, ...]]

    def __init__(self, seed: int | None = None) -> None:
        self.rng = random.Random(seed)
        self.clock = 0.0
        self.values: dict[str, Any] = {
            name: initial for name, (_, initial, _) in self.NODES.items()
        }
        self._beats: dict[int, int] = {1: 0, 2: 0}
        # A heartbeat counts from its first change on, never because of an old value.
        self._silent: dict[int, float] = {1: CONTROL_TIMEOUT, 2: CONTROL_TIMEOUT}

    def refuses(self, name: str, value: Any) -> bool:
        """True for a number outside a writable node's range; types are left to the server."""
        span = self.NODES[name][2] if name in self.WRITABLE else None
        if span is None or isinstance(value, bool) or not isinstance(value, int | float):
            return False
        return not span[0] <= value <= span[1]

    def write(self, name: str, value: Any) -> None:
        if name not in self.WRITABLE or self.refuses(name, value):
            raise ValueError(f"{name} refuses {value!r}")
        self.values[name] = value

    def step(self, dt: float) -> None:
        self.clock += dt
        self._referee(dt)
        self._scan(dt)
        for name, (kind, _, span) in self.NODES.items():
            if span and kind == D:
                self.values[name] = clamp(self.values[name], *span)

    def _referee(self, dt: float) -> None:
        """Give control to one side: the client PC (2) before the server (1), and only while its
        heartbeat changes. Whoever has control keeps it until the heartbeat stops."""
        values, live = self.values, {0: True}
        for side, name in ((1, "HmiServerBeat"), (2, "HmiClientBeat")):
            beat = values[name]
            self._silent[side] = 0.0 if beat != self._beats[side] else self._silent[side] + dt
            self._beats[side] = beat
            live[side] = beat != 0 and self._silent[side] < CONTROL_TIMEOUT
        if not live[values["HmiOwner"]]:
            values["HmiOwner"] = 0
        elif values["HmiOwner"] == 0:
            values["HmiOwner"] = 2 if live[2] else 1 if live[1] else 0

    def run(self, seconds: float, dt: float = 0.25) -> None:
        for _ in range(round(seconds / dt)):
            self.step(dt)

    def _scan(self, dt: float) -> None:
        raise NotImplementedError
