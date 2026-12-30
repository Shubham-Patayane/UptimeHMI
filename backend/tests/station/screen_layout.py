"""Shared layout fixtures for the screen parser tests."""

from station.core.tags import TAGS
from station.widgets.screens import (
    BASE_LAYER,
    DEFAULT_BUTTON,
    DEFAULT_LAYOUT,
    DEFAULT_SIZE,
    DEFAULT_STYLE,
    DEFAULT_THEME,
    KINDS,
    LIMITS,
    PROJECT_FONTS,
    STYLE_ICONS,
    STYLE_OPTION_DEFAULTS,
    parse_layout,
    place_in_rows,
)

__all__ = [
    "BASE_LAYER",
    "DEFAULT_BUTTON",
    "DEFAULT_LAYOUT",
    "DEFAULT_SIZE",
    "DEFAULT_STYLE",
    "DEFAULT_THEME",
    "FLOW",
    "KINDS",
    "LAYER",
    "LIMITS",
    "MAPPED",
    "PAGE",
    "PROJECT_FONTS",
    "PUMP",
    "STYLE_ICONS",
    "STYLE_OPTION_DEFAULTS",
    "TAGS",
    "TREND",
    "WIDGET",
    "layout",
    "parse_layout",
    "place_in_rows",
    "styled",
    "with_layers",
    "with_widgets",
]

PAGE = DEFAULT_LAYOUT["pages"][0]
WIDGET = PAGE["widgets"][0]
LAYER = PAGE["layers"][0]
FLOW = next(tag for tag in TAGS if tag["id"] == "flow")
PUMP = next(tag for tag in TAGS if tag["id"] == "pump")
MAPPED = {**FLOW, "id": "ua_flow", "node": "ns=1;s=Flow", "writable": False}
TREND = {
    "id": "plot",
    "kind": "trend",
    "tag": "flow",
    "label": "Inlet flow",
    "layer": "process",
    "x": 20,
    "y": 500,
    "w": 1240,
    "h": 200,
    "minutes": 5,
}


def styled(widget):
    # Parsed widgets always carry a style, so fixtures get the default one to compare round-trips.
    return (
        {**widget, "style": dict(DEFAULT_STYLE)}
        if isinstance(widget, dict) and "style" not in widget
        else widget
    )


def layout(*pages, components=(), template=None):
    return {"pages": list(pages), "components": list(components), "template": template}


def with_widgets(*widgets, **page):
    return layout({**PAGE, "widgets": [styled(w) for w in widgets], **page})


def with_layers(*layers, widgets=()):
    return with_widgets(*widgets, layers=list(layers))
