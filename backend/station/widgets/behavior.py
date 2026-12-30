"""What a widget does besides showing its tag: when it is shown, who may use it, what a click opens, a remark."""

from __future__ import annotations

from typing import Any

from station.core.tags import find_tag
from station.core.wire import InputError, is_finite
from station.widgets.check import exact_keys, label_text, page_target
from station.widgets.schema import CLICK_ACTIONS, LIMITS

ACCESS_ROLES = ("operator", "engineer", "admin")
_KEYS = {"showWhile", "confirm", "roles", "min", "max", "click", "note"}


def _show_while(raw: Any, catalog: list[dict[str, Any]]) -> dict[str, Any]:
    item = exact_keys(raw, ["tag", "on"])
    tag = find_tag(item["tag"], catalog) if isinstance(item["tag"], str) else None
    if not tag or tag["type"] != "boolean" or not isinstance(item["on"], bool):
        raise InputError("Visibility needs an on/off tag")
    return {"tag": tag["id"], "on": item["on"]}


def _roles(raw: Any) -> list[str]:
    known = [role for role in ACCESS_ROLES if isinstance(raw, list) and role in raw]
    if not isinstance(raw, list) or not raw or len(known) != len(raw):
        raise InputError("Access roles must be operator, engineer or admin, each once")
    return known


def _click(raw: Any, tag: dict[str, Any] | None) -> dict[str, Any]:
    item = exact_keys(raw, ["action", "target"])
    action = item["action"]
    if not isinstance(action, str) or action not in CLICK_ACTIONS:
        raise InputError(f"A click opens one of: {', '.join(CLICK_ACTIONS)}")
    if action == "trend" and (not tag or tag["type"] != "number"):
        raise InputError("A click can only show the trend of a number")
    target = page_target(item["target"], "Click target must be a page id or empty")
    return {"action": action, "target": "" if action == "trend" else target}


def parse_behavior(
    raw: Any, catalog: list[dict[str, Any]], widget: dict[str, Any]
) -> dict[str, Any]:
    if not isinstance(raw, dict) or not set(raw) <= _KEYS:
        raise InputError("Invalid widget behavior")
    out: dict[str, Any] = {}
    if "showWhile" in raw:
        out["showWhile"] = _show_while(raw["showWhile"], catalog)
    if "confirm" in raw:
        if not isinstance(raw["confirm"], bool):
            raise InputError("Ask before writing is on or off")
        if raw["confirm"] and widget["kind"] == "button" and widget["action"] == "momentary":
            raise InputError("A momentary button cannot ask before writing")
        if raw["confirm"]:
            out["confirm"] = True
    if "roles" in raw:
        out["roles"] = _roles(raw["roles"])
    for key in ("min", "max"):
        if key in raw:
            if not is_finite(raw[key]):
                raise InputError("An allowed range takes numbers")
            out[key] = raw[key]
    if "min" in out and "max" in out and out["min"] >= out["max"]:
        raise InputError("The allowed minimum must be below the maximum")
    if "click" in raw:
        out["click"] = _click(raw["click"], find_tag(widget["tag"], catalog))
    if "note" in raw:
        out["note"] = label_text(raw["note"], "Note", LIMITS["note"])
    return out
