from typing import Any

from station.core.wire import InputError, display, is_finite, type_of

TAGS: list[dict[str, Any]] = [
    {
        "id": "level",
        "label": "Tank level",
        "unit": "%",
        "type": "number",
        "min": 0,
        "max": 100,
        "writable": False,
    },
    {
        "id": "flow",
        "label": "Inlet flow",
        "unit": "L/min",
        "type": "number",
        "min": 0,
        "max": 120,
        "writable": False,
    },
    {
        "id": "temperature",
        "label": "Water temperature",
        "unit": "°C",
        "type": "number",
        "min": 0,
        "max": 60,
        "writable": False,
    },
    {
        "id": "pressure",
        "label": "Line pressure",
        "unit": "bar",
        "type": "number",
        "min": 0,
        "max": 6,
        "writable": False,
    },
    {
        "id": "pump",
        "label": "Feed pump",
        "unit": "",
        "type": "boolean",
        "min": 0,
        "max": 1,
        "writable": True,
    },
    {
        "id": "target",
        "label": "Target level",
        "unit": "%",
        "type": "number",
        "min": 10,
        "max": 95,
        "writable": True,
    },
    {
        "id": "speed",
        "label": "Pump speed",
        "unit": "%",
        "type": "number",
        "min": 15,
        "max": 100,
        "writable": True,
    },
    {
        "id": "drain",
        "label": "Drain valve",
        "unit": "",
        "type": "boolean",
        "min": 0,
        "max": 1,
        "writable": True,
    },
]


def find_tag(tag_id: Any, catalog: list[dict[str, Any]] = TAGS) -> dict[str, Any] | None:
    return next((tag for tag in catalog if tag["id"] == tag_id), None)


def validate_write(tag_id: Any, value: Any) -> None:
    tag = find_tag(tag_id)
    if not tag or not tag["writable"]:
        raise InputError("Unknown or read-only tag")
    if type_of(value) != tag["type"]:
        raise InputError(f"Expected {tag['type']} for {tag['label']}")
    if tag["type"] == "number" and (
        not is_finite(value) or value < tag["min"] or value > tag["max"]
    ):
        raise InputError(
            f"{tag['label']} must be between {display(tag['min'])} and {display(tag['max'])}"
        )
