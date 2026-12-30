"""The overview, controls, trends and alarms pages of the hot-water demo plant."""

from typing import Any

from station.plant_demo.build import (
    AMBER,
    COLD,
    GREEN,
    HOT,
    RED,
    _cells,
    _compact,
    _frame,
    _line,
    _options,
    _page,
    _rows,
    _style,
    _trend,
    _w,
)
from station.plant_demo.hot_water_looks import COP, TANK_TEMP


def overview() -> dict[str, Any]:
    """The plant drawing with its live values."""
    return _page(
        "overview",
        "Overview",
        [
            # Charge loop: heat pump into the top of the tank and back from its bottom. Heating loop: the circulation
            # pump draws from the tank, feeds the heating loop and the return closes back into the tank.
            _frame("frame-circuit", "Heating circuit", (20, 90, 860, 410)),
            # Pipes run under the equipment that follows and end at its walls, level with the ports of the drawings.
            *[
                _line(wid, label, tag, points, color, arrows=True)
                for wid, label, tag, points, color in (
                    (
                        "pipe-charge",
                        "Heat pump flow",
                        "ua_HeatPumpRunning",
                        [[190, 210], [322, 210]],
                        HOT,
                    ),
                    (
                        "pipe-charge-return",
                        "Heat pump return",
                        "ua_HeatPumpRunning",
                        [[322, 292], [190, 292]],
                        COLD,
                    ),
                    ("pipe-supply", "Supply to pump", "ua_LoopFlow", [[438, 210], [512, 210]], HOT),
                    ("pipe-loop", "Supply to loop", "ua_LoopFlow", [[568, 210], [650, 210]], HOT),
                    (
                        "pipe-return",
                        "Loop return",
                        "ua_LoopFlow",
                        [[750, 210], [820, 210], [820, 333], [438, 333]],
                        COLD,
                    ),
                )
            ],
            _w("heatpump", "heat-pump", "Heat pump", "ua_HeatPumpRunning", (60, 133, 140, 240)),
            _w(
                "buffertank",
                "tank",
                "Buffer tank",
                "ua_TankLevel",
                (310, 135, 140, 246),
                _style(("<=", 15, RED, True), ("<=", 25, AMBER)),
            ),
            _w(
                "inlinepump",
                "circ-pump",
                "Circulation pump",
                "ua_CircPumpRunning",
                (480, 155, 120, 113),
            ),
            _w("radiator", "loop", "Heating loop", "ua_LoopFlow", (630, 136, 140, 151)),
            *[
                _compact("led", wid, label, tag, box, accent=accent)
                for (wid, label, tag, accent), box in zip(
                    [
                        ("led-immersion", "Immersion heater", "ua_ImmersionOn", AMBER),
                        ("led-makeup", "Make-up valve", "ua_MakeupValveOpen", AMBER),
                        ("led-low-level", "Low level", "ua_LowLevel", RED),
                        ("led-over-temp", "Over-temperature", "ua_OverTemp", RED),
                    ],
                    _cells(40, 440, 820, 40, 4),
                    strict=True,
                )
            ],
            # Stat cards: the bottom band shares one height across both columns.
            *[
                _w("reading", wid, label, tag, box, style)
                for (wid, label, tag, style), box in zip(
                    [
                        ("tank-temp", "Tank temperature", "ua_TankTemp", TANK_TEMP),
                        ("supply-temp", "Supply", "ua_SupplyTemp", None),
                        ("return-temp", "Return", "ua_ReturnTemp", _style(("<", 35, AMBER, True))),
                        (
                            "loop-flow",
                            "Loop flow",
                            "ua_LoopFlow",
                            _style(("<", 2, AMBER), sparkline=True),
                        ),
                        ("stored", "Stored energy", "calc_tank_kwh", None),
                        ("loop-dt", "Loop ΔT", "calc_loop_dt", None),
                    ],
                    [*_cells(20, 520, 860, 200, 4), *_cells(900, 520, 360, 200, 2)],
                    strict=True,
                )
            ],
            _w("radial", "cop", "Heat pump COP", "ua_Cop", (900, 90, 360, 190), _style(*COP)),
            *[
                _w("reading", wid, label, tag, box, style)
                for (wid, label, tag, style), box in zip(
                    [
                        ("hp-power", "Heat output", "ua_HeatPumpPower", _style(sparkline=True)),
                        ("elec-power", "Electrical input", "calc_elec_kw", None),
                        ("outdoor", "Outdoor", "ua_OutdoorTemp", None),
                        ("tap-demand", "Tap demand", "ua_TapDemand", None),
                    ],
                    [cell for y in (300, 410) for cell in _cells(900, y, 360, 90, 2)],
                    strict=True,
                )
            ],
        ],
    )


def controls() -> dict[str, Any]:
    """Everything an operator may change, with its feedback."""
    return _page(
        "controls",
        "Controls",
        [
            _frame("frame-heating", "Heat pump & tank", (20, 90, 610, 300)),
            *_rows(
                40,
                130,
                570,
                [
                    ("toggle", "hp-enable", "Heat pump enable", "ua_HeatPumpEnable"),
                    ("setpoint", "temp-sp", "Tank setpoint", "ua_TempSetpoint"),
                    ("stepper", "hysteresis", "Hysteresis", "ua_Hysteresis", {}, {"step": 0.5}),
                    ("toggle", "immersion-enable", "Immersion heater enable", "ua_ImmersionEnable"),
                    ("toggle", "auto-makeup", "Automatic make-up", "ua_AutoMakeup"),
                ],
            ),
            _frame("frame-circulation", "Circulation", (650, 90, 610, 300)),
            *_rows(
                670,
                130,
                570,
                [
                    ("toggle", "circ-cmd", "Circulation pump", "ua_CircPumpCmd"),
                    ("slider", "circ-speed", "Pump speed", "ua_CircPumpSpeed"),
                    (
                        "segmented",
                        "circ-speed-sp",
                        "Speed preset",
                        "ua_CircPumpSpeed",
                        {},
                        _options(
                            (0, "Off"), (40, "40 %"), (60, "60 %"), (80, "80 %"), (100, "100 %")
                        ),
                    ),
                    ("reading", "circ-flow", "Loop flow", "ua_LoopFlow"),
                    ("reading", "circ-return", "Return temperature", "ua_ReturnTemp"),
                ],
            ),
            # Feedback: lamps, then stat cards that trend the values a setpoint change moves.
            _frame("frame-feedback", "Feedback", (20, 410, 1240, 310)),
            *[
                _compact("led", wid, label, tag, box, accent=accent)
                for (wid, label, tag, accent), box in zip(
                    [
                        ("fb-hp", "Heat pump running", "ua_HeatPumpRunning", GREEN),
                        ("fb-circ", "Circulation running", "ua_CircPumpRunning", GREEN),
                        ("fb-immersion", "Immersion heater on", "ua_ImmersionOn", AMBER),
                        ("fb-makeup", "Make-up valve open", "ua_MakeupValveOpen", AMBER),
                    ],
                    _cells(40, 450, 1200, 40, 4),
                    strict=True,
                )
            ],
            *[
                _w("reading", wid, label, tag, box, style)
                for (wid, label, tag, style), box in zip(
                    [
                        ("fb-tank-temp", "Tank temperature", "ua_TankTemp", TANK_TEMP),
                        ("fb-tank-level", "Tank level", "ua_TankLevel", None),
                        ("fb-supply", "Supply temperature", "ua_SupplyTemp", None),
                        ("fb-cop", "Heat pump COP", "ua_Cop", _style(*COP, sparkline=True)),
                    ],
                    _cells(40, 510, 1200, 190, 4),
                    strict=True,
                )
            ],
        ],
    )


def trends() -> dict[str, Any]:
    """The last minutes of the main values."""
    return _page(
        "trends",
        "Trends",
        [
            _trend(wid, label, tag, box, minutes)
            for (wid, label, tag, minutes), box in zip(
                [
                    ("trend-tank", "Tank temperature", "ua_TankTemp", 15),
                    ("trend-flow", "Loop flow", "ua_LoopFlow", 15),
                    ("trend-return", "Return temperature", "ua_ReturnTemp", 60),
                    ("trend-power", "Heat pump output", "ua_HeatPumpPower", 60),
                ],
                [cell for y in (90, 415) for cell in _cells(20, y, 1240, 305, 2)],
                strict=True,
            )
        ],
    )


def alarms() -> dict[str, Any]:
    """The list of active alarms."""
    return _page(
        "alarms",
        "Alarms",
        [_w("alarmlist", "alarm-list", "Active alarms", "", (20, 90, 1240, 630), maxRows=15)],
    )
