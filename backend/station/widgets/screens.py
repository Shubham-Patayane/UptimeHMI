"""Public layout schema. Import parse_layout from here."""

from typing import Any

from station.core.tags import find_tag
from station.widgets.layout import parse_layout
from station.widgets.legacy import place_in_rows
from station.widgets.rules import (
    ANY_TAG_KINDS,
    DEFAULT_SIZE,
    KINDS,
    TAGLESS_KINDS,
    accepts_tag,
    binding_accepts,
    button_accepts,
    param_tag,
)
from station.widgets.schema import (
    BASE_LAYER,
    BUTTON_ACTIONS,
    CLOCK_FORMATS,
    DEFAULT_BUTTON,
    DEFAULT_STYLE,
    DEFAULT_THEME,
    DIAGRAM_TYPES,
    IMAGE_FITS,
    LIMITS,
    NAV_MODES,
    ORIENTATIONS,
    PAGE_ACTIONS,
    PARAM_PREFIX,
    PARAM_TYPES,
    PLUGIN_ID,
    PROJECT_FONTS,
    SCALINGS,
    STYLE_ICONS,
    STYLE_OPTION_DEFAULTS,
    SVG_PROPS,
    TREND_MINUTES,
    VALUE_FONTS,
)

__all__ = [
    "ANY_TAG_KINDS",
    "BASE_LAYER",
    "BUTTON_ACTIONS",
    "CLOCK_FORMATS",
    "DEFAULT_BUTTON",
    "DEFAULT_LAYOUT",
    "DEFAULT_SIZE",
    "DEFAULT_STYLE",
    "DEFAULT_THEME",
    "DIAGRAM_TYPES",
    "IMAGE_FITS",
    "KINDS",
    "LIMITS",
    "NAV_MODES",
    "ORIENTATIONS",
    "PAGE_ACTIONS",
    "PARAM_PREFIX",
    "PARAM_TYPES",
    "PLUGIN_ID",
    "PROJECT_FONTS",
    "SCALINGS",
    "STYLE_ICONS",
    "STYLE_OPTION_DEFAULTS",
    "SVG_PROPS",
    "TAGLESS_KINDS",
    "TREND_MINUTES",
    "VALUE_FONTS",
    "accepts_tag",
    "binding_accepts",
    "button_accepts",
    "param_tag",
    "parse_layout",
    "place_in_rows",
]


def _demo(*, kind: str, tag: str, layer: str, x: int, y: int, w: int, h: int) -> dict[str, Any]:
    label = find_tag(tag)["label"]  # type: ignore[index]
    return {
        "id": f"{kind}-{tag}",
        "kind": kind,
        "tag": tag,
        "layer": layer,
        "x": x,
        "y": y,
        "w": w,
        "h": h,
        "label": label,
        "style": dict(DEFAULT_STYLE),
    }


DEFAULT_LAYOUT: dict[str, Any] = {
    "pages": [
        {
            "id": "overview",
            "name": "Overview",
            "width": 1280,
            "height": 800,
            "scaling": "fit",
            "useTemplate": True,
            "layers": [
                {"id": "process", "name": "Process", "tag": "", "locked": False},
                {"id": "controls", "name": "Controls", "tag": "", "locked": False},
            ],
            "widgets": [
                _demo(kind="reading", tag="level", layer="process", x=20, y=20, w=290, h=110),
                _demo(kind="reading", tag="flow", layer="process", x=330, y=20, w=290, h=110),
                _demo(
                    kind="reading", tag="temperature", layer="process", x=640, y=20, w=290, h=110
                ),
                _demo(kind="reading", tag="pressure", layer="process", x=950, y=20, w=310, h=110),
                {
                    "id": "plant",
                    "kind": "diagram",
                    "tag": "",
                    "label": "Process diagram",
                    "layer": "process",
                    "x": 20,
                    "y": 150,
                    "w": 820,
                    "h": 410,
                    "style": dict(DEFAULT_STYLE),
                    "items": [
                        {"id": "p101", "type": "pump", "tag": "pump", "x": 16, "y": 62},
                        {"id": "tk101", "type": "tank", "tag": "level", "x": 50, "y": 42},
                        {"id": "xv102", "type": "valve", "tag": "drain", "x": 84, "y": 62},
                    ],
                    "pipes": [
                        {"id": "feed", "from": "p101", "to": "tk101", "tag": "pump"},
                        {"id": "out", "from": "tk101", "to": "xv102", "tag": "drain"},
                    ],
                },
                _demo(kind="toggle", tag="pump", layer="controls", x=860, y=150, w=400, h=120),
                _demo(kind="toggle", tag="drain", layer="controls", x=860, y=290, w=400, h=120),
                _demo(kind="setpoint", tag="target", layer="controls", x=860, y=430, w=400, h=130),
                {
                    "id": "trend-flow",
                    "kind": "trend",
                    "tag": "flow",
                    "label": "Inlet flow",
                    "layer": "process",
                    "x": 20,
                    "y": 580,
                    "w": 1240,
                    "h": 200,
                    "minutes": 5,
                    "style": dict(DEFAULT_STYLE),
                },
            ],
        },
        {
            "id": "transfer",
            "name": "Water transfer",
            "width": 1280,
            "height": 800,
            "scaling": "fit",
            "useTemplate": True,
            "layers": [dict(BASE_LAYER)],
            "widgets": [
                _demo(kind="bar", tag="level", layer="base", x=20, y=20, w=400, h=140),
                _demo(kind="reading", tag="flow", layer="base", x=440, y=20, w=260, h=140),
                _demo(kind="indicator", tag="pump", layer="base", x=720, y=20, w=260, h=140),
                _demo(kind="toggle", tag="pump", layer="base", x=20, y=180, w=260, h=120),
                _demo(kind="setpoint", tag="speed", layer="base", x=300, y=180, w=400, h=150),
                _demo(kind="toggle", tag="drain", layer="base", x=720, y=180, w=260, h=120),
            ],
        },
    ],
    "components": [],
    "template": None,
}
