"""Checks event scripts: their triggers, conditions and actions."""

import re
from typing import Any

from station.automation.checks import LIMITS, Known, checked_expression, is_printable
from station.core.tags import find_tag
from station.core.wire import InputError, field, is_integer

_SCRIPT_ID = re.compile(r"[\w-]{1,48}", re.ASCII)


_TIME = re.compile(r"(?:[01]\d|2[0-3]):[0-5]\d", re.ASCII)


def _trigger(
    value: Any, signals: list[dict[str, Any]], known: Known, subject: str
) -> dict[str, Any]:
    kind = field(value, "kind")
    match kind:
        case "change":
            if find_tag(value.get("tag"), signals) is None:
                raise InputError(f"{subject}: choose a tag to watch")
            return {"kind": kind, "tag": value["tag"]}
        case "rising" | "falling":
            checked_expression(value.get("expression"), known, f"{subject} trigger")
            return {"kind": kind, "expression": value["expression"]}
        case "interval":
            seconds = value.get("seconds")
            if not is_integer(seconds) or not 1 <= seconds <= LIMITS["interval"]:
                raise InputError(f"{subject}: repeat every 1 to {LIMITS['interval']} whole seconds")
            return {"kind": kind, "seconds": int(seconds)}
        case "schedule":
            at = value.get("time")
            if not isinstance(at, str) or not _TIME.fullmatch(at):
                raise InputError(f"{subject}: enter a daily time as HH:MM")
            return {"kind": kind, "time": at}
        case _:
            raise InputError(f"{subject}: unknown trigger")


def _actions(
    value: Any, signals: list[dict[str, Any]], known: Known, name: str, depth: int, count: list[int]
) -> list[dict[str, Any]]:
    if not isinstance(value, list):
        raise InputError(f"{name}: invalid action list")
    parsed = []
    for action in value:
        count[0] += 1
        if count[0] > LIMITS["actions"]:
            raise InputError(f"{name}: use up to {LIMITS['actions']} actions")
        kind = field(action, "kind")
        match kind:
            case "write":
                target = find_tag(action.get("tag"), signals)
                if not target or not target["writable"]:
                    raise InputError(f"{name}: write to a writable tag")
                checked_expression(action.get("expression"), known, f"{name} write")
                parsed.append(
                    {"kind": kind, "tag": action["tag"], "expression": action["expression"]}
                )
            case "delay":
                ms = action.get("ms")
                if not is_integer(ms) or not 1 <= ms <= LIMITS["delay"]:
                    raise InputError(f"{name}: delay 1 to {LIMITS['delay']} whole milliseconds")
                parsed.append({"kind": kind, "ms": int(ms)})
            case "log":
                message = action.get("message")
                if not is_printable(message, LIMITS["message"]):
                    raise InputError(
                        f"{name}: log messages need 1–{LIMITS['message']} printable characters"
                    )
                parsed.append({"kind": kind, "message": message.strip()})
            case "if":
                if depth >= LIMITS["depth"]:
                    raise InputError(f"{name}: nest conditions up to {LIMITS['depth']} levels")
                checked_expression(action.get("expression"), known, f"{name} if")
                parsed.append(
                    {
                        "kind": kind,
                        "expression": action["expression"],
                        "do": _actions(action.get("do"), signals, known, name, depth + 1, count),
                        "else": _actions(
                            action.get("else"), signals, known, name, depth + 1, count
                        ),
                    }
                )
            case _:
                raise InputError(f"{name}: unknown action")
    return parsed


def parse_scripts(value: Any, signals: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Script names, IDs and limits are checked here; a write's target must be writable.
    Written values are checked when the script runs."""
    if not isinstance(value, list) or len(value) > LIMITS["scripts"]:
        raise InputError(f"Use up to {LIMITS['scripts']} scripts")
    ids = {signal["id"] for signal in signals}

    def known(ref: str) -> bool:
        return ref in ids

    seen: set[str] = set()
    names: set[str] = set()
    scripts = []
    for script in value:
        script_id = field(script, "id")
        if (
            not isinstance(script_id, str)
            or not _SCRIPT_ID.fullmatch(script_id)
            or script_id in seen
        ):
            raise InputError("Scripts need unique, valid IDs")
        seen.add(script_id)
        if not is_printable(script.get("name"), 48):
            raise InputError("Script names must contain 1–48 printable characters")
        name = script["name"].strip()
        if name.lower() in names:
            raise InputError("Script names must be unique")
        names.add(name.lower())
        if not isinstance(script.get("enabled"), bool):
            raise InputError(f"{name}: invalid enable flag")
        trigger = _trigger(script.get("trigger"), signals, known, name)
        condition = script["condition"] if "condition" in script else ""
        if condition != "":
            checked_expression(condition, known, f"{name} condition")
        actions = _actions(script.get("actions"), signals, known, name, 0, [0])
        if not actions:
            raise InputError(f"{name}: add at least one action")
        scripts.append(
            {
                "id": script_id,
                "name": name,
                "enabled": script["enabled"],
                "trigger": trigger,
                "condition": condition,
                "actions": actions,
            }
        )
    return scripts
