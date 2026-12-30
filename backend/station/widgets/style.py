"""Widget style, thresholds and display options."""

import math
import re
from typing import Any

from station.core.wire import InputError, has_control, text_length
from station.widgets.check import exact_keys, pick, whole
from station.widgets.schema import (
    ID_PATTERN,
    LABEL_POSITIONS,
    LIMITS,
    MAX_RADIUS,
    MAX_STYLE_DECIMALS,
    MAX_THRESHOLDS,
    REFLOW_DEVICES,
    REFLOW_SPANS,
    STYLE_FONTS,
    STYLE_ICONS,
    STYLE_OPTION_DEFAULTS,
    STYLE_SIZES,
    THRESHOLD_OPS,
    VALUE_ALIGNS,
    VALUE_FORMATS,
    VALUE_SIZES,
    VARIANTS,
)

_HEX_COLOR = re.compile(r"#[0-9a-fA-F]{6}")
_THRESHOLD_COLOR = re.compile(r"^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$")


def color(value: Any) -> bool:
    return isinstance(value, str) and (value == "" or bool(_HEX_COLOR.fullmatch(value)))


_LATER_STYLE: dict[str, Any] = {
    "valueMap": "",
    "expression": "",
    "variant": "card",
    "size": "md",
    "accent": "",
    "showState": True,
    "thresholds": [],
    "hideOn": [],
    **STYLE_OPTION_DEFAULTS,
}


def thresholds(raw: Any) -> list[dict[str, Any]]:
    if not isinstance(raw, list):
        raise InputError("Thresholds must be a list")
    if len(raw) > MAX_THRESHOLDS:
        raise InputError(f"At most {MAX_THRESHOLDS} colour limits per widget")
    out: list[dict[str, Any]] = []
    for item in raw:
        if isinstance(item, dict):
            item = {"blink": False, "fill": False, **item}
        rule = exact_keys(item, ["op", "value", "color", "blink", "fill"])
        op = rule["op"]
        if not isinstance(op, str) or op not in THRESHOLD_OPS:
            raise InputError(f"Threshold operator must be {', '.join(THRESHOLD_OPS)}")
        val = rule["value"]
        if isinstance(val, bool) or not isinstance(val, (int, float)) or not math.isfinite(val):
            raise InputError("Threshold value must be a number")
        color = rule["color"]
        if not isinstance(color, str) or not _THRESHOLD_COLOR.fullmatch(color):
            raise InputError("Threshold color must be a hex color")
        if not isinstance(rule["blink"], bool):
            raise InputError("Threshold blink must be true or false")
        if not isinstance(rule["fill"], bool):
            raise InputError("Threshold fill must be true or false")
        entry: dict[str, Any] = {
            "op": op,
            "value": float(val) if isinstance(val, float) else val,
            "color": color,
        }
        if rule["blink"]:
            entry["blink"] = True
        if rule["fill"]:
            entry["fill"] = True
        out.append(entry)
    return out


def options(style: dict[str, Any]) -> dict[str, Any]:
    decimals = style["decimals"]
    if decimals != "auto":
        decimals = whole(
            decimals, 0, MAX_STYLE_DECIMALS, f"Decimals must be auto or 0–{MAX_STYLE_DECIMALS}"
        )
    if not isinstance(style["showUnit"], bool):
        raise InputError("Show unit must be true or false")
    if not isinstance(style["sparkline"], bool):
        raise InputError("Sparkline must be true or false")
    icon = style["icon"]
    if icon != "" and (not isinstance(icon, str) or icon not in STYLE_ICONS):
        raise InputError("Widget icon must be empty or one of the listed icons")
    if not isinstance(style["ring"], bool):
        raise InputError("Full ring must be true or false")
    limit = LIMITS["stateText"]
    for words in (style["onText"], style["offText"]):
        if not isinstance(words, str) or text_length(words) > limit or has_control(words):
            raise InputError(f"On and off text must be up to {limit} printable characters")
    if not isinstance(style["filled"], bool):
        raise InputError("Filled must be true or false")
    parsed = {
        "font": pick(STYLE_FONTS, style["font"], "Widget font"),
        "valueSize": pick(VALUE_SIZES, style["valueSize"], "Value size"),
        "decimals": decimals,
        "showUnit": style["showUnit"],
        "labelPosition": pick(LABEL_POSITIONS, style["labelPosition"], "Label position"),
        "align": pick(VALUE_ALIGNS, style["align"], "Value alignment"),
        "sparkline": style["sparkline"],
        "icon": icon,
        "ring": style["ring"],
        "onText": style["onText"],
        "offText": style["offText"],
        "filled": style["filled"],
        "format": pick(VALUE_FORMATS, style["format"], "Value format"),
        "span": pick(REFLOW_SPANS, style["span"], "Reflow width"),
    }
    return {key: value for key, value in parsed.items() if value != STYLE_OPTION_DEFAULTS[key]}


# Stored in REFLOW_DEVICES order so equal choices save identically.
def hide_on(raw: Any) -> list[str]:
    if not isinstance(raw, list) or not all(
        isinstance(d, str) and d in REFLOW_DEVICES and raw.index(d) == i for i, d in enumerate(raw)
    ):
        raise InputError(f"Hide on must list {', '.join(REFLOW_DEVICES)} at most once each")
    return [d for d in REFLOW_DEVICES if d in raw]


def style(raw: Any) -> dict[str, Any]:
    if isinstance(raw, dict):
        raw = {**_LATER_STYLE, **raw}
    style = exact_keys(
        raw,
        [
            "fill",
            "stroke",
            "text",
            "radius",
            "hideHeader",
            "valueMap",
            "expression",
            "variant",
            "size",
            "accent",
            "showState",
            "thresholds",
            "hideOn",
            *STYLE_OPTION_DEFAULTS,
        ],
    )

    def _hex(c: Any) -> bool:
        return isinstance(c, str) and (c == "" or bool(_HEX_COLOR.fullmatch(c)))

    if not (
        (_hex(style["fill"]) or style["fill"] == "transparent")
        and (_hex(style["stroke"]) or style["stroke"] == "transparent")
        and _hex(style["text"])
    ):
        raise InputError("Widget colors must be empty or #rrggbb")
    radius = whole(style["radius"], 0, MAX_RADIUS, f"Corner radius must be 0–{MAX_RADIUS} pixels")
    if not isinstance(style["hideHeader"], bool):
        raise InputError("Hide header must be true or false")
    value_map = style["valueMap"]
    if not isinstance(value_map, str) or (value_map != "" and not ID_PATTERN.fullmatch(value_map)):
        raise InputError("Value map must be an id or empty")
    expression = style["expression"]
    limit = LIMITS["expression"]
    if (
        not isinstance(expression, str)
        or text_length(expression) > limit
        or has_control(expression)
    ):
        raise InputError(f"Expression must be up to {limit} printable characters")
    variant, size = style["variant"], style["size"]
    if not isinstance(variant, str) or variant not in VARIANTS:
        raise InputError(f"Widget variant must be {', '.join(VARIANTS)}")
    if not isinstance(size, str) or size not in STYLE_SIZES:
        raise InputError(f"Widget size must be {', '.join(STYLE_SIZES)}")
    if not _hex(style["accent"]):
        raise InputError("Accent color must be empty or #rrggbb")
    if not isinstance(style["showState"], bool):
        raise InputError("Show state must be true or false")
    parsed_thresholds = thresholds(style["thresholds"])
    parsed_hide = hide_on(style["hideOn"])
    result = {
        "fill": style["fill"],
        "stroke": style["stroke"],
        "text": style["text"],
        "radius": radius,
        "hideHeader": style["hideHeader"],
        "valueMap": value_map,
        "expression": expression,
        "variant": variant,
        "size": size,
        "accent": style["accent"],
        "showState": style["showState"],
    }
    if parsed_thresholds:
        result["thresholds"] = parsed_thresholds
    if parsed_hide:
        result["hideOn"] = parsed_hide
    return {**result, **options(style)}
