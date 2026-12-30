import math
import re
from typing import Any

from station.core.tags import find_tag
from station.core.wire import (
    InputError,
    display,
    has_control,
    is_finite,
    is_safe_integer,
    text_length,
    type_of,
)

ALARM_LIMIT = 64
MAX_DELAY_MS = 3_600_000
SEVERITIES = ("info", "warning", "critical")
LEVELS = ("hihi", "high", "low", "lolo")
SHELVE_MINUTES = (15, 60, 480, None)
_OPTIONS = ("onDelayMs", "offDelayMs", "notify")
_ID = re.compile(r"[\w-]{1,48}", re.ASCII)

TANK_ALARMS: list[dict[str, Any]] = [
    {
        "id": "tank-high",
        "label": "High tank level",
        "tag": "level",
        "enabled": True,
        "severity": "warning",
        "kind": "high",
        "threshold": 85,
        "hysteresis": 5,
    },
    {
        "id": "tank-low",
        "label": "Low tank level",
        "tag": "level",
        "enabled": True,
        "severity": "warning",
        "kind": "low",
        "threshold": 20,
        "hysteresis": 5,
    },
]


def is_high(kind: str) -> bool:
    return kind in ("high", "hihi")


def reset_point(rule: dict[str, Any]) -> float:
    if is_high(rule["kind"]):
        return rule["threshold"] - rule["hysteresis"]
    return rule["threshold"] + rule["hysteresis"]


def _options(rule: dict[str, Any]) -> dict[str, Any]:
    """Defaults (0 ms, no notify) are omitted so older projects round-trip unchanged."""
    out: dict[str, Any] = {}
    for key in ("onDelayMs", "offDelayMs"):
        if key not in rule:
            continue
        value = rule[key]
        if not is_safe_integer(value) or not 0 <= value <= MAX_DELAY_MS:
            raise InputError(f"Alarm delays must be whole milliseconds from 0 to {MAX_DELAY_MS}")
        if value:
            out[key] = int(value)
    if "notify" in rule and type_of(rule["notify"]) != "boolean":
        raise InputError("Invalid alarm notify flag")
    if rule.get("notify"):
        out["notify"] = True
    return out


def _rule(rule: Any, signals: list[dict[str, Any]], ids: set[str]) -> dict[str, Any]:
    if (
        not isinstance(rule, dict)
        or not isinstance(rule.get("id"), str)
        or not _ID.fullmatch(rule["id"])
        or rule["id"] in ids
    ):
        raise InputError("Alarm rules need unique, valid IDs")
    ids.add(rule["id"])
    label, enabled, severity, kind = (
        rule.get("label"),
        rule.get("enabled"),
        rule.get("severity"),
        rule.get("kind"),
    )
    if (
        not isinstance(label, str)
        or not label.strip()
        or text_length(label) > 48
        or has_control(label)
    ):
        raise InputError("Alarm labels must contain 1–48 printable characters")
    if type_of(enabled) != "boolean" or severity not in SEVERITIES:
        raise InputError("Invalid alarm enable flag or severity")
    signal = find_tag(rule.get("tag"), signals)
    if not signal:
        raise InputError(f"Missing signal for alarm “{label}”. Rebind or remove the alarm first.")
    base = {
        "id": rule["id"],
        "label": label.strip(),
        "enabled": enabled,
        "severity": severity,
        "tag": signal["id"],
        "kind": kind,
    }
    allowed = (
        set(base) | ({"state"} if kind == "state" else {"threshold", "hysteresis"}) | set(_OPTIONS)
    )
    if any(key not in allowed for key in rule):
        raise InputError("Unexpected alarm field. Only monitoring conditions are supported.")
    if kind == "state":
        if signal["type"] != "boolean" or type_of(rule.get("state")) != "boolean":
            raise InputError("State alarms require a boolean signal and state")
        return {**base, "state": rule["state"], **_options(rule)}
    if kind not in LEVELS or signal["type"] != "number":
        raise InputError("Choose HiHi, high, low or LoLo for a numeric signal")
    threshold, hysteresis = rule.get("threshold"), rule.get("hysteresis")
    if not is_finite(threshold) or not is_finite(hysteresis) or hysteresis < 0:
        raise InputError("Enter a finite threshold and non-negative hysteresis")
    reset = reset_point(rule)
    if (
        not math.isfinite(reset)
        or (hysteresis > 0 and reset == threshold)
        or min(threshold, reset) < signal["min"]
        or max(threshold, reset) > signal["max"]
    ):
        raise InputError(
            "Threshold and reset must be distinct for nonzero hysteresis and within "
            f"{display(signal['min'])}–{display(signal['max'])} {signal['unit']}"
        )
    return {**base, "threshold": threshold, "hysteresis": hysteresis, **_options(rule)}


def parse_alarms(rules: Any, signals: list[dict[str, Any]]) -> list[dict[str, Any]]:
    if not isinstance(rules, list) or len(rules) > ALARM_LIMIT:
        raise InputError(f"Use up to {ALARM_LIMIT} alarm rules")
    ids: set[str] = set()
    return [_rule(rule, signals, ids) for rule in rules]


def parse_shelve(minutes: Any, reason: Any) -> tuple[int | None, str]:
    """`minutes` of None shelves until an operator unshelves."""
    if type_of(minutes) not in ("number", "null") or minutes not in SHELVE_MINUTES:
        raise InputError("Shelve for 15 min, 1 h, 8 h or until unshelved")
    if (
        not isinstance(reason, str)
        or not reason.strip()
        or text_length(reason) > 120
        or has_control(reason)
    ):
        raise InputError("Enter a shelve reason of 1–120 printable characters")
    return (None if minutes is None else int(minutes)), reason.strip()


def alarm_condition(rule: dict[str, Any], value: Any) -> str:
    """An absent or invalid reading is never evidence of a return to normal."""
    if not rule["enabled"]:
        return "disabled"
    if rule["kind"] == "state":
        if type_of(value) != "boolean":
            return "unavailable"
        return "raise" if value == rule["state"] else "clear"
    if not is_finite(value):
        return "unavailable"
    high = is_high(rule["kind"])
    if (value >= rule["threshold"]) if high else (value <= rule["threshold"]):
        return "raise"
    reset = reset_point(rule)
    if (value <= reset) if high else (value >= reset):
        return "clear"
    return "hold"
