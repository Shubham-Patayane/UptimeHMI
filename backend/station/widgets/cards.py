"""UptimeHMI widget cards: kind, title, default size, tag rule and inspector fields.

The catalog lives in `shared/widget-cards.json`. TypeScript and Python both load that file, so a
contributor edits one card source. Converted built-in kinds keep their fields on the widget. New
simple kinds set `packed` and store those fields in `props`.
"""

from __future__ import annotations

import json
import re
from pathlib import Path
from typing import Any

from station.core.wire import InputError, has_control, is_finite, is_integer, text_length
from station.paths import contract

BUTTON_ACTIONS = ("momentary", "toggle", "write", "nav", "dialog")
PACKED_FACES = ("chip", "readout", "lamp", "bar", "button")
_PAGE = re.compile(r"[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}")
_KIND = re.compile(r"[a-z][a-z0-9]{0,31}")
_HOLDS = ("text", "number", "flag", "choice", "page")
_BINDS = ("none", "number", "boolean", "writable", "any", "optional")
_GROUPS = ("P&ID", "Schematic", "Instruments", "Controls", "Charts", "Custom", "Components")


def catalog_path() -> Path:
    """The card file both sides read."""
    return contract("widget-cards.json")


def _field(raw: Any, kind: str) -> dict[str, Any]:
    if not isinstance(raw, dict):
        raise ValueError(f"Invalid {kind} field")
    key, title, hold = raw.get("key"), raw.get("title"), raw.get("hold")
    if not isinstance(key, str) or not isinstance(title, str) or hold not in _HOLDS:
        raise ValueError(f"Invalid {kind} field")
    field = dict(raw)
    if "choices" in field and isinstance(field["choices"], list):
        field["choices"] = tuple(field["choices"])
    when = field.get("when")
    if isinstance(when, dict) and isinstance(when.get("oneOf"), list):
        field["when"] = {**when, "oneOf": tuple(when["oneOf"])}
    return field


def _card(raw: Any, seen: set[str]) -> dict[str, Any]:
    if not isinstance(raw, dict):
        raise ValueError("Invalid widget card")
    kind = raw.get("kind")
    if not isinstance(kind, str) or not _KIND.fullmatch(kind) or kind in seen:
        raise ValueError("Invalid widget card kind")
    seen.add(kind)
    size = raw.get("size")
    if (
        not isinstance(raw.get("title"), str)
        or not raw["title"]
        or not isinstance(size, list)
        or len(size) != 2
        or not all(isinstance(n, int) and not isinstance(n, bool) for n in size)
        or raw.get("bind") not in _BINDS
        or raw.get("group") not in _GROUPS
        or not isinstance(raw.get("description"), str)
        or not isinstance(raw.get("fields"), list)
    ):
        raise ValueError(f"Invalid {kind} card")
    packed = raw.get("packed") is True
    face = raw.get("face")
    if packed and face not in PACKED_FACES:
        raise ValueError(f"Packed {kind} needs a face")
    if not packed and face is not None:
        raise ValueError(f"{kind} is not packed")
    card = {
        "kind": kind,
        "title": raw["title"],
        "size": (int(size[0]), int(size[1])),
        "bind": raw["bind"],
        "group": raw["group"],
        "description": raw["description"],
        "fields": tuple(_field(field, kind) for field in raw["fields"]),
        "packed": packed,
    }
    if packed:
        card["face"] = face
    return card


def load_cards(path: Path | None = None) -> tuple[dict[str, Any], ...]:
    file = path or catalog_path()
    raw = json.loads(file.read_text(encoding="utf-8"))
    if not isinstance(raw, list) or not raw:
        raise ValueError("Widget card catalog is empty")
    seen: set[str] = set()
    return tuple(_card(item, seen) for item in raw)


WIDGET_CARDS: tuple[dict[str, Any], ...] = load_cards()

_CARDS = {card["kind"]: card for card in WIDGET_CARDS}


def card_of(kind: Any) -> dict[str, Any] | None:
    return _CARDS.get(kind) if isinstance(kind, str) else None


def card_kinds() -> tuple[str, ...]:
    return tuple(card["kind"] for card in WIDGET_CARDS)


def card_keys(kind: Any) -> list[str]:
    card = card_of(kind)
    if card is None:
        return []
    return ["props"] if card["packed"] else [field["key"] for field in card["fields"]]


def bindable_keys(kind: Any) -> tuple[str, ...]:
    card = card_of(kind)
    keys = ["label"]
    if card is None:
        return tuple(keys)
    keys.extend(field["key"] for field in card["fields"] if field.get("bindable"))
    return tuple(keys)


def parse_card_props(raw: Any, card: dict[str, Any]) -> dict[str, Any]:
    if not isinstance(raw, dict):
        raise InputError(f"Invalid {card['title']} props")
    allowed = {field["key"] for field in card["fields"]}
    if any(key not in allowed for key in raw):
        raise InputError(f"Unexpected {card['title']} field")
    props: dict[str, Any] = {}
    for field in card["fields"]:
        value = raw[field["key"]] if field["key"] in raw else field.get("fallback")
        hold, title = field["hold"], field["title"]
        if hold in ("text", "page"):
            if not isinstance(value, str) or text_length(value) > 64 or has_control(value):
                raise InputError(f"{title} must be a short text")
            if hold == "page" and value != "" and not _PAGE.fullmatch(value):
                raise InputError(f"{title} must be a page id or empty")
            props[field["key"]] = value
        elif hold == "number":
            if not is_finite(value):
                raise InputError(f"{title} must be a finite number")
            if field.get("whole") and not is_integer(value):
                raise InputError(f"{title} must be a whole number")
            if "min" in field and value < field["min"]:
                raise InputError(f"{title} must be at least {field['min']}")
            if "max" in field and value > field["max"]:
                raise InputError(f"{title} must be at most {field['max']}")
            props[field["key"]] = value
        elif hold == "flag":
            if not isinstance(value, bool):
                raise InputError(f"{title} must be true or false")
            props[field["key"]] = value
        else:
            choices = field.get("choices") or ()
            if isinstance(value, bool) or value not in choices:
                raise InputError(f"{title} must be {', '.join(map(str, choices))}")
            props[field["key"]] = value
    return props


def card_accepts(kind: Any, tag: dict[str, Any]) -> bool:
    card = card_of(kind)
    if card is None or card["bind"] == "none":
        return False
    if card["bind"] in ("any", "optional"):
        return True
    if card["bind"] == "writable":
        return bool(tag["writable"])
    return tag["type"] == card["bind"]
