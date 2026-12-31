"""The dashboard page of the hot-water demo plant."""

from typing import Any

from station.plant_demo.build import AMBER, GREEN, RED, _frame, _page, _rows, _style, _trend, _w
from station.plant_demo.hot_water_looks import COP


def dashboard() -> dict[str, Any]:
    """Is the water hot enough, where is it heading, and what can the operator change?

    The tank temperature leads. Under it the heat takes its way from the heat pump through the tank to the loop,
    and one column on the right holds the controls and the alarms.
    """
    return _page("dashboard", "Dashboard", [*_heading_for(), *_way_of_the_heat(), *_operator()])


def _heading_for() -> list[dict[str, Any]]:
    return [_trend("dash-trend", "Tank temperature", "ua_TankTemp", (20, 90, 840, 300), 60)]


def _way_of_the_heat() -> list[dict[str, Any]]:
    return [
        _frame("dash-frame-pump", "Heat pump", (20, 410, 266, 300)),
        *_rows(
            40,
            450,
            226,
            [
                ("led", "dash-hp", "Running", "ua_HeatPumpRunning", {"accent": GREEN}),
                ("reading", "dash-output", "Heat output", "ua_HeatPumpPower"),
                ("reading", "dash-elec", "Electrical input", "calc_elec_kw"),
                ("reading", "dash-cop", "COP", "ua_Cop", _limits(*COP)),
                ("reading", "dash-outdoor", "Outdoor", "ua_OutdoorTemp"),
            ],
        ),
        _frame("dash-frame-tank", "Buffer tank", (307, 410, 266, 300)),
        _w(
            "tank",
            "dash-tank",
            "Tank level",
            "ua_TankLevel",
            (327, 440, 226, 200),
            _style(("<=", 15, RED), ("<=", 25, AMBER)),
        ),
        *_rows(327, 650, 226, [("reading", "dash-stored", "Stored energy", "calc_tank_kwh")]),
        _frame("dash-frame-loop", "Heating loop", (594, 410, 266, 300)),
        *_rows(
            614,
            450,
            226,
            [
                ("led", "dash-circ", "Pump running", "ua_CircPumpRunning", {"accent": GREEN}),
                ("reading", "dash-flow", "Flow", "ua_LoopFlow"),
                ("reading", "dash-supply", "Supply", "ua_SupplyTemp"),
                ("reading", "dash-return", "Return", "ua_ReturnTemp"),
                ("reading", "dash-dt", "Loop ΔT", "calc_loop_dt"),
            ],
        ),
    ]


def _operator() -> list[dict[str, Any]]:
    return [
        _frame("dash-frame-set", "Settings", (880, 90, 380, 300)),
        *_rows(
            900,
            130,
            340,
            [
                ("setpoint", "dash-setpoint", "Tank setpoint", "ua_TempSetpoint"),
                ("slider", "dash-circ-speed", "Pump speed", "ua_CircPumpSpeed"),
                ("toggle", "dash-hp-enable", "Heat pump", "ua_HeatPumpEnable"),
                ("toggle", "dash-circ-enable", "Circulation pump", "ua_CircPumpCmd"),
                ("recipe", "dash-preset", "Preset", "", {}, {"confirm": True}),
            ],
        ),
        _w("alarmlist", "dash-alarms", "Alarms", "", (880, 410, 380, 300), maxRows=5),
    ]


def _limits(*limits: tuple[Any, ...]) -> dict[str, Any]:
    return {"thresholds": _style(*limits)["thresholds"]}
