"""Modbus tags and devices for the Modbus tests."""

ENGINEER = {"name": "Sam", "role": "engineer", "local": False}


LEVEL = {
    "id": "mb_level",
    "label": "Tank level",
    "type": "number",
    "unit": "%",
    "min": 0,
    "max": 100,
    "table": "holding",
    "address": 0,
    "writable": False,
}


PUMP = {
    "id": "mb_pump",
    "label": "Feed pump",
    "type": "boolean",
    "unit": "",
    "min": 0,
    "max": 1,
    "table": "coil",
    "address": 1,
    "writable": True,
}


def number(tag_id, table, address, **more):
    return {**LEVEL, "id": tag_id, "table": table, "address": address, "max": 1e9, **more}
