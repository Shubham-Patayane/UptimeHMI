"""The dashboard page of the hot-water demo plant."""

from typing import Any

from station.plant_demo.build import (
    AMBER,
    BLUE,
    GREEN,
    GREY,
    ORANGE,
    RED,
    _cells,
    _compact,
    _frame,
    _page,
    _rows,
    _style,
    _w,
)
from station.plant_demo.hot_water_looks import COP


def dashboard() -> dict[str, Any]:
    """The same plant as an operator summary, with stat tiles, gauges, a status pill and buttons."""
    return _page(
        "dashboard",
        "Dashboard",
        [
            _frame("dash-frame-today", "Today", (20, 90, 1240, 90)),
            *[
                _w(
                    "reading",
                    wid,
                    label,
                    tag,
                    box,
                    _style(*limits, variant="tile", icon=icon, accent=accent),
                )
                for (wid, label, tag, icon, accent, limits), box in zip(
                    [
                        (
                            "dash-tile-level",
                            "Tank level",
                            "ua_TankLevel",
                            "droplet",
                            BLUE,
                            (("<=", 15, RED), ("<=", 25, AMBER)),
                        ),
                        ("dash-tile-cop", "Heat pump COP", "ua_Cop", "gauge", GREEN, COP),
                        ("dash-tile-flow", "Loop flow", "ua_LoopFlow", "activity", ORANGE, ()),
                        ("dash-tile-outdoor", "Outdoor", "ua_OutdoorTemp", "thermometer", GREY, ()),
                    ],
                    _cells(40, 112, 1200, 60, 4),
                    strict=True,
                )
            ],
            _frame("dash-frame-tank", "Buffer tank", (20, 200, 610, 270)),
            _w(
                "tank",
                "dash-tank",
                "Tank level",
                "ua_TankLevel",
                (40, 232, 150, 222),
                _style(("<=", 15, RED), ("<=", 25, AMBER)),
            ),
            _w("gauge", "dash-cop", "Heat pump COP", "ua_Cop", (205, 232, 175, 222), _style(*COP)),
            *_rows(
                395,
                247,
                215,
                [
                    ("progress", "dash-level", "Tank level", "ua_TankLevel"),
                    ("bar", "dash-output", "Heat output", "ua_HeatPumpPower"),
                    ("progress", "dash-speed", "Pump speed", "ua_CircPumpSpeed"),
                    ("bar", "dash-stored", "Stored energy", "calc_tank_kwh"),
                ],
            ),
            _frame("dash-frame-hp", "Heat pump", (650, 200, 610, 270)),
            _w("label", "dash-title", "Hot water", "", (670, 222, 430, 46), _style(valueSize="lg")),
            _w(
                "indicator",
                "dash-hp-state",
                "Heat pump",
                "ua_HeatPumpRunning",
                (1120, 230, 120, 30),
                _style(variant="pill", onText="Heating", offText="Idle"),
            ),
            _w(
                "stepper",
                "dash-setpoint",
                "Setpoint",
                "ua_TempSetpoint",
                (670, 274, 275, 40),
                _style(variant="compact"),
                step=1,
            ),
            _w(
                "recipe",
                "dash-preset",
                "Preset",
                "",
                (965, 274, 275, 40),
                _style(variant="compact"),
                confirm=True,
            ),
            _w(
                "button",
                "dash-boost",
                "Boost 60 °C",
                "ua_TempSetpoint",
                (670, 322, 275, 40),
                _style(variant="compact", filled=True, icon="flame"),
                action="write",
                target="",
                writeValue=60,
            ),
            _w(
                "button",
                "dash-eco",
                "Eco 45 °C",
                "ua_TempSetpoint",
                (965, 322, 275, 40),
                _style(variant="compact", icon="thermometer"),
                action="write",
                target="",
                writeValue=45,
            ),
            _w(
                "button",
                "dash-hp-enable",
                "Heat pump",
                "ua_HeatPumpEnable",
                (670, 370, 275, 40),
                _style(variant="compact", icon="power"),
                action="toggle",
                target="",
                writeValue=1,
            ),
            _w(
                "button",
                "dash-circ-enable",
                "Circulation pump",
                "ua_CircPumpCmd",
                (965, 370, 275, 40),
                _style(variant="compact", icon="fan"),
                action="toggle",
                target="",
                writeValue=1,
            ),
            _compact(
                "slider", "dash-circ-speed", "Pump speed", "ua_CircPumpSpeed", (670, 418, 570, 40)
            ),
            _w(
                "barchart",
                "dash-temps",
                "Temperatures",
                "",
                (20, 490, 255, 230),
                bars=[
                    {"tag": "ua_SupplyTemp", "label": "Supply", "color": RED},
                    {"tag": "ua_TankTemp", "label": "Tank", "color": BLUE},
                    {"tag": "ua_ReturnTemp", "label": "Return", "color": ORANGE},
                ],
                max=80,
            ),
            _frame("dash-frame-status", "Status", (295, 490, 255, 230)),
            *_rows(
                315,
                520,
                215,
                [
                    (
                        "led",
                        "dash-circ",
                        "Circulation pump",
                        "ua_CircPumpRunning",
                        {"accent": GREEN},
                    ),
                    (
                        "led",
                        "dash-immersion",
                        "Immersion heater",
                        "ua_ImmersionOn",
                        {"accent": AMBER},
                    ),
                    (
                        "led",
                        "dash-makeup",
                        "Make-up valve",
                        "ua_MakeupValveOpen",
                        {"accent": AMBER},
                    ),
                    ("led", "dash-over-temp", "Over-temperature", "ua_OverTemp", {"accent": RED}),
                ],
            ),
            _frame("dash-frame-loop", "Supply & return", (570, 490, 265, 230)),
            *_rows(
                590,
                520,
                225,
                [
                    ("bar", "dash-supply", "Supply", "ua_SupplyTemp"),
                    ("bar", "dash-return", "Return", "ua_ReturnTemp"),
                    ("reading", "dash-dt", "Loop ΔT", "calc_loop_dt"),
                    ("reading", "dash-elec", "Electrical input", "calc_elec_kw"),
                ],
            ),
            _w("alarmlist", "dash-alarms", "Alarms", "", (855, 490, 405, 230), maxRows=5),
        ],
    )
