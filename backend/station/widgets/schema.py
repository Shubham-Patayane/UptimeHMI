"""Layout contract loaded from shared/layout.json. TypeScript reads the same file."""

from __future__ import annotations

import json
import re
from pathlib import Path
from typing import Any

from station.paths import contract


def schema_path() -> Path:
    """The layout file both sides read."""
    return contract("layout.json")


SCHEMA: dict[str, Any] = json.loads(schema_path().read_text(encoding="utf-8"))
LIMITS: dict[str, Any] = SCHEMA["limits"]
APP_THEME_COLORS = tuple(SCHEMA["appThemeColors"])
DIAGRAM_TYPES = tuple(SCHEMA["diagramTypes"])
TREND_MINUTES = tuple(SCHEMA["trendMinutes"])
IMAGE_FITS = tuple(SCHEMA["imageFits"])
CLOCK_FORMATS = tuple(SCHEMA["clockFormats"])
NAV_MODES = tuple(SCHEMA["navModes"])
CLICK_ACTIONS = tuple(SCHEMA["clickActions"])
ORIENTATIONS = tuple(SCHEMA["orientations"])
SVG_PROPS = tuple(SCHEMA["svgProps"])
BUTTON_ACTIONS = tuple(SCHEMA["buttonActions"])
PAGE_ACTIONS = tuple(SCHEMA["pageActions"])
CHOICE_KINDS = tuple(SCHEMA["choiceKinds"])
SCALINGS = tuple(SCHEMA["scalings"])
REFLOW_DEVICES = tuple(SCHEMA["reflowDevices"])
REFLOW_SPANS = tuple(SCHEMA["reflowSpans"])
VARIANTS = tuple(SCHEMA["variants"])
STYLE_SIZES = tuple(SCHEMA["styleSizes"])
THRESHOLD_OPS = tuple(SCHEMA["thresholdOps"])
MAX_THRESHOLDS = SCHEMA["maxThresholds"]
STYLE_FONTS = tuple(SCHEMA["styleFonts"])
VALUE_FORMATS = tuple(SCHEMA["valueFormats"])
VALUE_SIZES = tuple(SCHEMA["valueSizes"])
LABEL_POSITIONS = tuple(SCHEMA["labelPositions"])
VALUE_ALIGNS = tuple(SCHEMA["valueAligns"])
MAX_STYLE_DECIMALS = SCHEMA["maxStyleDecimals"]
PROJECT_FONTS = tuple(SCHEMA["projectFonts"])
VALUE_FONTS = ("theme", *PROJECT_FONTS)
STYLE_ICONS = tuple(SCHEMA["styleIcons"])
MAX_RADIUS = SCHEMA["maxRadius"]
PARAM_TYPES = tuple(SCHEMA["paramTypes"])
PARAM_PREFIX = SCHEMA["paramPrefix"]
PLUGIN_ID = re.compile(SCHEMA["pluginPattern"])
ID_PATTERN = re.compile(SCHEMA["idPattern"])
TALL_KINDS = tuple(SCHEMA["tallKinds"])
DEFAULT_BUTTON: dict[str, Any] = dict(SCHEMA["defaultButton"])
BASE_LAYER: dict[str, Any] = dict(SCHEMA["baseLayer"])
DEFAULT_STYLE: dict[str, Any] = dict(SCHEMA["defaultStyle"])
STYLE_OPTION_DEFAULTS: dict[str, Any] = dict(SCHEMA["styleOptionDefaults"])
DEFAULT_THEME: dict[str, Any] = dict(SCHEMA["defaultTheme"])
WIDGET_KEYS: dict[str, tuple[str, ...]] = {
    kind: tuple(keys) for kind, keys in SCHEMA["widgetKeys"].items()
}


def extra_widget_keys(kind: str) -> tuple[str, ...]:
    if kind in WIDGET_KEYS:
        return WIDGET_KEYS[kind]
    from station.widgets.cards import card_kinds

    if kind not in card_kinds() and PLUGIN_ID.fullmatch(kind):
        return WIDGET_KEYS["plugin"]
    return ()
