from collections.abc import Sequence
from typing import Any

from station.core.tags import find_tag, validate_write
from station.core.wire import InputError, display, is_finite, is_integer, text_length, type_of

LIMITS = {
    "steps": 64,
    "name": 60,
    "seconds": 120,
    "repeats": 20,
    "executions": 500,
    "duration": 600,
}
OPERATORS = (">=", "<=", "==", "!=", ">", "<")
NO_SIMULATOR = "Simulator tags are not available while a client PC runs this project's sequences"
type Mappings = Sequence[dict[str, Any]]

DEFAULT_PROGRAM: dict[str, Any] = {
    "name": "Tank rinse cycle",
    "steps": [
        {"kind": "write", "tag": "speed", "value": 70},
        {"kind": "write", "tag": "target", "value": 68},
        {"kind": "write", "tag": "pump", "value": False},
        {"kind": "jump", "tag": "level", "op": "<=", "value": 62, "to": 7},
        {"kind": "write", "tag": "drain", "value": True},
        {"kind": "until", "tag": "level", "op": "<=", "value": 62, "timeout": 20},
        {"kind": "write", "tag": "drain", "value": False},
        {"kind": "write", "tag": "pump", "value": True},
        {"kind": "until", "tag": "level", "op": ">=", "value": 67, "timeout": 45},
        {"kind": "wait", "seconds": 2},
        {"kind": "repeat", "to": 3, "times": 1},
    ],
}


def _as_object(value: Any) -> dict[str, Any]:
    if not isinstance(value, dict):
        raise InputError("Expected an object")
    return value


def _integer(value: Any, maximum: int, label: str) -> int:
    if not is_integer(value) or value < 1 or value > maximum:
        raise InputError(f"{label} must be a whole number from 1 to {maximum}")
    return int(value)


def _duration(value: Any) -> int | float:
    if (
        not is_finite(value)
        or not is_integer(value * 2)
        or value < 0.5
        or value > LIMITS["seconds"]
    ):
        raise InputError(f"Use 0.5 to {LIMITS['seconds']} seconds in half-second increments")
    return value


def _signal(tag_id: Any, mappings: Mappings, simulator: bool) -> dict[str, Any] | None:
    tag = find_tag(tag_id, list(mappings)) or find_tag(tag_id)
    if tag is not None and not simulator and "node" not in tag:
        raise InputError(NO_SIMULATOR)
    return tag


def _condition(step: dict[str, Any], mappings: Mappings, simulator: bool) -> dict[str, Any]:
    tag = _signal(step.get("tag"), mappings, simulator)
    op = step.get("op") if step.get("op") in OPERATORS else None
    value = step.get("value")
    if not tag or not op:
        raise InputError("Choose a valid tag and comparison")
    if tag["type"] == "boolean":
        if type_of(value) != "boolean" or op not in ("==", "!="):
            raise InputError("Use equality or inequality with an on/off value")
    elif not is_finite(value) or value < tag["min"] or value > tag["max"]:
        raise InputError(
            f"{tag['label']} must be between {display(tag['min'])} and {display(tag['max'])}"
        )
    return {"tag": tag["id"], "op": op, "value": value}


def _write(step: dict[str, Any], mappings: Mappings, simulator: bool) -> dict[str, Any]:
    tag_id, value = step.get("tag"), step.get("value")
    if not isinstance(tag_id, str):
        raise InputError("Choose a writable tag")
    mapping = find_tag(tag_id, list(mappings))
    if mapping is None:
        if not simulator and find_tag(tag_id):
            raise InputError(NO_SIMULATOR)
        validate_write(tag_id, value)
    elif not mapping["writable"]:
        raise InputError(
            f"{mapping['label']} is read-only. An engineer can allow HMI writes in PLC connection."
        )
    elif type_of(value) != mapping["type"] or (
        mapping["type"] == "number" and not is_finite(value)
    ):
        raise InputError(f"Expected {mapping['type']} for {mapping['label']}")
    elif mapping["type"] == "number" and not mapping["min"] <= value <= mapping["max"]:
        raise InputError(
            f"{mapping['label']} must be between {display(mapping['min'])} and {display(mapping['max'])}"
        )
    return {"kind": "write", "tag": tag_id, "value": value}


def _step(
    value: Any, position: int, count: int, mappings: Mappings, simulator: bool
) -> dict[str, Any]:
    step = _as_object(value)
    kind = step.get("kind")
    match kind:
        case "write":
            return _write(step, mappings, simulator)
        case "wait":
            return {"kind": kind, "seconds": _duration(step.get("seconds"))}
        case "until":
            return {
                "kind": kind,
                **_condition(step, mappings, simulator),
                "timeout": _duration(step.get("timeout")),
            }
        case "jump":
            return {
                "kind": kind,
                **_condition(step, mappings, simulator),
                "to": _integer(step.get("to"), count, "Destination"),
            }
        case "repeat":
            if position == 1:
                raise InputError("Repeat needs an earlier step")
            return {
                "kind": kind,
                "to": _integer(step.get("to"), position - 1, "Destination"),
                "times": _integer(step.get("times"), LIMITS["repeats"], "Repeats"),
            }
        case _:
            raise InputError("Unknown step type")


def parse_program(value: Any, mappings: Mappings = (), simulator: bool = True) -> dict[str, Any]:
    """Validate a sequence. Writes may target simulator tags or OPC UA mappings marked writable;
    conditions may read any of them. With `simulator=False` (a client PC hosts the sequences)
    only PLC mappings are allowed, because a client has no simulator."""
    program = _as_object(value)
    name, steps = program.get("name"), program.get("steps")
    if not isinstance(name, str) or text_length(name) > LIMITS["name"] or not name.strip():
        raise InputError(f"Enter a sequence name of 1 to {LIMITS['name']} characters")
    if not isinstance(steps, list) or not steps or len(steps) > LIMITS["steps"]:
        raise InputError(f"A sequence needs 1 to {LIMITS['steps']} steps")
    parsed = []
    for index, step in enumerate(steps, start=1):
        try:
            parsed.append(_step(step, index, len(steps), mappings, simulator))
        except InputError as error:
            raise InputError(f"Step {index}: {error}") from None
    return {"name": name.strip(), "steps": parsed}


def plc_tags(program: dict[str, Any], mappings: Mappings) -> set[str]:
    """IDs of the OPC UA mappings a parsed program reads or writes."""
    mapped = {tag["id"] for tag in mappings}
    return {step["tag"] for step in program["steps"] if step.get("tag") in mapped}
