"""The demo project that ships with UptimeHMI: a hot-water plant for the simulated heating PLC."""

from station.plant_demo.build import BOTTOM, ENDPOINTS, RED, TOP
from station.plant_demo.hot_water import hot_water
from station.plant_demo.seed import PLANTS, first_start, main, seed

__all__ = [
    "BOTTOM",
    "ENDPOINTS",
    "PLANTS",
    "RED",
    "TOP",
    "first_start",
    "hot_water",
    "main",
    "seed",
]
