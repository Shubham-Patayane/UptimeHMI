"""A 200 L hot-water cylinder heated by an air-source heat pump, with a loop to the taps."""

import math
from typing import ClassVar

from simulators.opcua.plant import (
    CONTROL,
    CONTROL_WRITABLE,
    B,
    D,
    Plant,
    Spec,
    clamp,
    toward,
)


class Heating(Plant):
    NODES: ClassVar[dict[str, Spec]] = {
        "TankTemp": (D, 44.0, (10, 90)),
        "TankLevel": (D, 92.0, (0, 100)),
        "SupplyTemp": (D, 43.7, (5, 90)),
        "ReturnTemp": (D, 42.0, (5, 90)),
        "LoopFlow": (D, 0.0, (0, 40)),
        "TapDemand": (D, 0.0, (0, 20)),
        "OutdoorTemp": (D, 7.0, (-15, 35)),
        "HeatPumpPower": (D, 0.0, (0, 12)),
        "Cop": (D, 0.0, (0, 6)),
        "HeatPumpRunning": (B, False, None),
        "CircPumpRunning": (B, False, None),
        "ImmersionOn": (B, False, None),
        "MakeupValveOpen": (B, False, None),
        "LowLevel": (B, False, None),
        "OverTemp": (B, False, None),
        "TempSetpoint": (D, 50.0, (35, 65)),
        "Hysteresis": (D, 4.0, (1, 10)),
        "HeatPumpEnable": (B, True, None),
        "CircPumpCmd": (B, True, None),
        "CircPumpSpeed": (D, 60.0, (0, 100)),
        "ImmersionEnable": (B, False, None),
        "AutoMakeup": (B, True, None),
        **CONTROL,
    }
    WRITABLE = (
        "TempSetpoint",
        "Hysteresis",
        "HeatPumpEnable",
        "CircPumpCmd",
        "CircPumpSpeed",
        "ImmersionEnable",
        "AutoMakeup",
        *CONTROL_WRITABLE,
    )
    VOLUME, MAINS, ROOM, CP = 200.0, 10.0, 20.0, 4.186  # L, °C, °C, kJ/(kg·K)
    TANK_UA, LOOP_UA = 0.003, 0.03  # kW/K standing loss of the cylinder and of the loop pipework
    DAY = 600.0  # one simulated day of weather and tap use, in seconds

    def __init__(self, seed: int | None = None) -> None:
        super().__init__(seed)
        self.taps = True  # tests switch the random tap draws off
        self._mean = 7.0
        self._thermal = 0.0
        self._bursts: list[list[float]] = []

    def _demand(self, dt: float) -> float:
        if not self.taps:
            return 0.0
        phase = self.clock / self.DAY % 1
        profile = (
            0.3
            + 3 * math.exp(-(((phase - 0.3) / 0.05) ** 2))
            + 2.5 * math.exp(-(((phase - 0.8) / 0.06) ** 2))
        )
        if self.rng.random() < dt / 120:  # a shower or a sink being filled
            self._bursts.append([self.rng.uniform(5, 25), self.rng.uniform(3, 10)])
        for burst in self._bursts:
            burst[0] -= dt
        self._bursts = [burst for burst in self._bursts if burst[0] > 0]
        return profile + sum(flow for _, flow in self._bursts) + self.rng.gauss(0, 0.05)

    def _scan(self, dt: float) -> None:
        v, rng = self.values, self.rng
        self._mean = toward(self._mean, 7.0, dt, 1800) + rng.gauss(0, 0.03) * math.sqrt(dt)
        v["OutdoorTemp"] = outdoor = self._mean + 4 * math.sin(2 * math.pi * self.clock / self.DAY)
        v["TapDemand"] = tap = clamp(self._demand(dt), 0, 20)

        temp, level = v["TankTemp"], v["TankLevel"]
        low = v["LowLevel"] = level < 20
        over = v["OverTemp"] = temp > 75
        if v["AutoMakeup"] and level < 85:
            v["MakeupValveOpen"] = True
        elif not v["AutoMakeup"] or level >= 95:
            v["MakeupValveOpen"] = False
        makeup = 6.0 if v["MakeupValveOpen"] else 0.0  # L/min
        v["TankLevel"] = (
            level + (makeup / 60 / self.VOLUME * 100 - 0.006) * dt
        )  # minus vent and seal losses

        setpoint = v["TempSetpoint"]
        if not v["HeatPumpEnable"] or over or temp >= setpoint:
            v["HeatPumpRunning"] = False
        elif temp <= setpoint - v["Hysteresis"]:
            v["HeatPumpRunning"] = True
        capacity = clamp(10.0 + 0.15 * (outdoor - 7), 3, 12) if v["HeatPumpRunning"] else 0.0
        self._thermal = toward(
            self._thermal, capacity, dt, 30
        )  # compressor soft start and run-down
        v["HeatPumpPower"] = self._thermal
        cop = 4.5 + 0.06 * (outdoor - 7) - 0.075 * (temp - 35)
        v["Cop"] = clamp(cop, 1, 6) if self._thermal > 0.05 else 0.0

        if not v["ImmersionEnable"] or low or over or temp >= 65:
            v["ImmersionOn"] = False
        elif temp < 63:
            v["ImmersionOn"] = True

        # The circulation pump has dry-run protection.
        v["CircPumpRunning"] = circulating = v["CircPumpCmd"] and not low
        v["LoopFlow"] = flow = toward(
            v["LoopFlow"], 0.4 * v["CircPumpSpeed"] if circulating else 0.0, dt, 3
        )
        drawn = flow + tap > 0.5
        v["SupplyTemp"] = toward(
            v["SupplyTemp"], temp - 0.3 if drawn else self.ROOM, dt, 5 if drawn else 240
        )
        if flow > 0.5:  # slower water spends longer in the pipework and returns cooler
            back = self.ROOM + (v["SupplyTemp"] - self.ROOM) * math.exp(
                -self.LOOP_UA / (flow / 60 * self.CP)
            )
            v["ReturnTemp"] = toward(v["ReturnTemp"], back, dt, 10)
        else:
            v["ReturnTemp"] = toward(v["ReturnTemp"], self.ROOM, dt, 300)

        mass = self.VOLUME * max(level, 5) / 100
        heat = (
            self._thermal + (3.0 if v["ImmersionOn"] else 0.0) - self.TANK_UA * (temp - self.ROOM)
        )  # kW
        mixing = (
            (tap + makeup) * (self.MAINS - temp) + (v["ReturnTemp"] - temp) * flow
        ) / 60  # kg·K/s
        v["TankTemp"] = temp + (heat / self.CP + mixing) * dt / mass
