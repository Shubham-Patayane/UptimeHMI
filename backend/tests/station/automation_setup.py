"""Virtual tags, scripts and an online link for the automation tests."""

ADMIN = {"role": "admin", "name": "Root", "local": False}


SETPOINT = {
    "id": "ua_setpoint",
    "label": "Setpoint",
    "type": "number",
    "unit": "%",
    "min": 0,
    "max": 100,
    "node": "ns=1;s=TempSetpoint",
    "writable": True,
}


def calc(tag_id, expression, **extra):
    return {
        "id": tag_id,
        "label": tag_id,
        "unit": "",
        "type": "number",
        "min": 0,
        "max": 100,
        "expression": expression,
        **extra,
    }


def script(actions, trigger=None, **extra):
    return {
        "id": "s1",
        "name": "Rinse",
        "enabled": True,
        "trigger": trigger or {"kind": "interval", "seconds": 1},
        "condition": "",
        "actions": actions,
        **extra,
    }


def entries(station, action):
    return [entry for entry in station.journal.entries() if entry["action"] == action]
