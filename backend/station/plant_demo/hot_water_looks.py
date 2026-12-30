"""Colours the pages of the hot-water demo plant share."""

from station.plant_demo.build import (
    AMBER,
    RED,
    _style,
)

# Colour only marks abnormal values, matching the alarm limits of this plant.
TANK_TEMP = _style((">=", 75, RED, True), (">=", 65, AMBER), ("<", 40, AMBER), sparkline=True)
COP = (("<", 2, RED), ("<", 3, AMBER))
