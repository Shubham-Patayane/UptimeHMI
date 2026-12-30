"""PLC tags for the OPC UA tests."""

TANK = {
    "id": "ua_tank",
    "label": "Tank temperature",
    "type": "number",
    "unit": "°C",
    "min": 10,
    "max": 90,
    "node": "ns=1;s=TankTemp",
    "writable": False,
}
