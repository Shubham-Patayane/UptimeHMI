"""The manifest of a custom widget: what it is called, binds and offers for editing."""

import re
from typing import Any

from station.core import wire
from station.widgets.cards import card_kinds
from station.widgets.screens import LIMITS, PLUGIN_ID

PROP_TYPES = ("string", "number", "boolean")


FIELD_HOLDS = ("text", "number", "flag", "choice")


BINDS = ("none", "number", "boolean", "writable", "any", "optional")


_ENTRY = re.compile(r"[A-Za-z0-9_-][A-Za-z0-9_.-]{0,63}\.(js|ts|tsx)")


_PROP_KEY = re.compile(r"[A-Za-z][A-Za-z0-9_]{0,63}")


_TAG_ID = re.compile(r"[\w-]{1,64}", re.ASCII)


TAG_LIMIT = 64


DEFAULT_SIZE = (320, 220)


_HOLD_OF = {"string": "text", "number": "number", "boolean": "flag"}


_TYPE_OF = {"text": "string", "choice": "string", "number": "number", "flag": "boolean"}


def _text(value: Any, limit: int, required: bool) -> str | None:
    if not isinstance(value, str) or wire.text_length(value) > limit or wire.has_control(value):
        return None
    value = value.strip()
    return None if required and not value else value


def _prop(raw: Any) -> dict[str, Any] | None:
    if (
        not isinstance(raw, dict)
        or not isinstance(raw.get("key"), str)
        or not _PROP_KEY.fullmatch(raw["key"])
    ):
        return None
    kind, default = raw.get("type"), raw.get("default")
    label = _text(raw.get("label", raw["key"]), LIMITS["label"], True)
    fits = {
        "string": isinstance(default, str)
        and wire.text_length(default) <= LIMITS["customText"]
        and not wire.has_control(default),
        "number": wire.is_finite(default),
        "boolean": isinstance(default, bool),
    }
    if label is None or kind not in PROP_TYPES or not fits[kind]:
        return None
    return {"key": raw["key"], "label": label, "type": kind, "default": default}


def _size(value: Any) -> list[int] | None:
    if value is None:
        return list(DEFAULT_SIZE)
    sw, sh, low = LIMITS["screenWidth"]["max"], LIMITS["screenHeight"]["max"], LIMITS["minSize"]
    if (
        not isinstance(value, list)
        or len(value) != 2
        or not all(wire.is_integer(v) for v in value)
        or not low <= value[0] <= sw
        or not low <= value[1] <= sh
    ):
        return None
    return [int(value[0]), int(value[1])]


def _field(raw: Any) -> dict[str, Any] | None:
    if (
        not isinstance(raw, dict)
        or not isinstance(raw.get("key"), str)
        or not _PROP_KEY.fullmatch(raw["key"])
    ):
        return None
    hold = raw.get("hold")
    title = _text(raw.get("title", raw.get("label", raw["key"])), LIMITS["label"], True)
    fallback = raw.get("fallback", raw.get("default"))
    if title is None or hold not in FIELD_HOLDS:
        return None
    fits = {
        "text": isinstance(fallback, str)
        and wire.text_length(fallback) <= LIMITS["customText"]
        and not wire.has_control(fallback),
        "choice": isinstance(fallback, str)
        and wire.text_length(fallback) <= LIMITS["customText"]
        and not wire.has_control(fallback),
        "number": wire.is_finite(fallback),
        "flag": isinstance(fallback, bool),
    }
    if not fits[hold]:
        return None
    field: dict[str, Any] = {"key": raw["key"], "title": title, "hold": hold, "fallback": fallback}
    if raw.get("bindable") is True:
        field["bindable"] = True
    if hold == "choice":
        choices = raw.get("choices")
        if (
            not isinstance(choices, list)
            or not choices
            or len(choices) > 16
            or not all(
                isinstance(choice, str) and choice and wire.text_length(choice) <= 32
                for choice in choices
            )
            or fallback not in choices
        ):
            return None
        field["choices"] = list(dict.fromkeys(choices))
    if hold == "number":
        if "min" in raw:
            if not wire.is_finite(raw["min"]):
                return None
            field["min"] = raw["min"]
        if "max" in raw:
            if not wire.is_finite(raw["max"]):
                return None
            field["max"] = raw["max"]
    return field


def _fields_from_props(props: list[dict[str, Any]]) -> list[dict[str, Any]]:
    return [
        {
            "key": item["key"],
            "title": item["label"],
            "hold": _HOLD_OF[item["type"]],
            "fallback": item["default"],
        }
        for item in props
    ]


def _props_from_fields(fields: list[dict[str, Any]]) -> list[dict[str, Any]]:
    props = []
    for field in fields:
        kind = _TYPE_OF[field["hold"]]
        default = field["fallback"]
        if kind == "string" and not isinstance(default, str):
            default = str(default)
        props.append(
            {"key": field["key"], "label": field["title"], "type": kind, "default": default}
        )
    return props


def parse_manifest(raw: Any, folder: str) -> dict[str, Any]:
    """The listing entry for one plugin folder; raises InputError when the manifest is unusable."""
    if not isinstance(raw, dict):
        raise wire.InputError("Manifest must be a JSON object")
    if raw.get("id") != folder or not PLUGIN_ID.fullmatch(folder):
        raise wire.InputError("Manifest id must match its folder name")
    if folder in card_kinds():
        raise wire.InputError("Widget id cannot match a built-in kind")
    title = _text(raw.get("title"), LIMITS["label"], True)
    description = _text(raw.get("description", ""), 200, False)
    entry = raw.get("entry", "widget.js")
    size = _size(raw.get("size", raw.get("defaultSize")))
    bind = raw.get("bind", "optional")
    if title is None or description is None or size is None:
        raise wire.InputError(
            "Manifest needs a title, a short description and a valid default size"
        )
    if not isinstance(entry, str) or not _ENTRY.fullmatch(entry):
        raise wire.InputError("Manifest entry must be a .js, .ts or .tsx file in the plugin folder")
    if bind not in BINDS:
        raise wire.InputError(
            "Manifest bind must be none, number, boolean, writable, any or optional"
        )
    fields_raw, props_raw = raw.get("fields"), raw.get("props", [])
    fields: list[dict[str, Any]]
    props: list[dict[str, Any]]
    if fields_raw is not None:
        if not isinstance(fields_raw, list) or len(fields_raw) > LIMITS["customProps"]:
            raise wire.InputError(
                f"Manifest fields must be a list of up to {LIMITS['customProps']} entries"
            )
        parsed_fields = [_field(item) for item in fields_raw]
        if any(item is None for item in parsed_fields) or len(
            {item["key"] for item in parsed_fields if item}
        ) != len(parsed_fields):
            raise wire.InputError(
                "Each manifest field needs a unique key, a title, a hold and a matching fallback"
            )
        fields = [item for item in parsed_fields if item]
        props = _props_from_fields(fields)
    else:
        if not isinstance(props_raw, list) or len(props_raw) > LIMITS["customProps"]:
            raise wire.InputError(
                f"Manifest props must be a list of up to {LIMITS['customProps']} entries"
            )
        parsed_props = [_prop(p) for p in props_raw]
        if any(p is None for p in parsed_props) or len(
            {p["key"] for p in parsed_props if p}
        ) != len(parsed_props):
            raise wire.InputError(
                "Each manifest prop needs a unique key, a label, a type and a matching default"
            )
        props = [p for p in parsed_props if p]
        fields = _fields_from_props(props)
    tags = raw.get("tags")
    declared = None
    if tags is not None:
        if (
            not isinstance(tags, list)
            or len(tags) > TAG_LIMIT
            or not all(isinstance(tag, str) and _TAG_ID.fullmatch(tag) for tag in tags)
        ):
            raise wire.InputError(f"Manifest tags must be a list of up to {TAG_LIMIT} tag IDs")
        declared = list(dict.fromkeys(tags))
    listing = {
        "id": folder,
        "title": title,
        "description": description,
        "entry": entry,
        "defaultSize": size,
        "size": size,
        "bind": bind,
        "props": props,
        "fields": fields,
        "sdk": fields_raw is not None,
    }
    if declared is not None:
        listing["tags"] = declared
    return listing
