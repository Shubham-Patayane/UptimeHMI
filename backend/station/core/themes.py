"""App themes a project carries, so every panel can offer them without a rebuild."""

from __future__ import annotations

import re
from typing import Any

from station.core.wire import InputError, field, has_control, text_length
from station.widgets.schema import APP_THEME_COLORS, LIMITS

_ID = re.compile(r"[a-z][a-z0-9-]{0,31}")
_COLOR = re.compile(r"#[0-9a-fA-F]{6}")


def _theme(value: Any) -> dict[str, Any]:
    theme_id, name, colors = field(value, "id"), field(value, "name"), field(value, "colors")
    if not isinstance(theme_id, str) or not _ID.fullmatch(theme_id):
        raise InputError("A theme needs a lower-case id")
    if (
        not isinstance(name, str)
        or not name.strip()
        or text_length(name) > LIMITS["name"]
        or has_control(name)
    ):
        raise InputError(f"Theme names must contain 1–{LIMITS['name']} printable characters")
    if value.get("scheme") not in ("light", "dark"):
        raise InputError(f"Theme {name}: scheme must be light or dark")
    if not isinstance(colors, dict) or set(colors) != set(APP_THEME_COLORS):
        raise InputError(f"Theme {name}: expected every theme colour and no others")
    for key in APP_THEME_COLORS:
        # The colours become CSS on every panel, so nothing but a plain hex colour may pass.
        if not isinstance(colors[key], str) or not _COLOR.fullmatch(colors[key]):
            raise InputError(f"Theme {name}: {key} must be a colour such as #1f8fb0")
    return {
        "id": theme_id,
        "name": name.strip(),
        "scheme": value["scheme"],
        "colors": {key: colors[key] for key in APP_THEME_COLORS},
    }


def parse_themes(value: Any) -> list[dict[str, Any]]:
    """Validate the themes of a project.

    Args:
        value: The ``themes`` field as the browser sent it.

    Returns:
        The checked themes, holding only known fields.

    Raises:
        InputError: If a theme is incomplete, or an id or name is used twice.
    """
    if not isinstance(value, list) or len(value) > LIMITS["appThemes"]:
        raise InputError(f"Expected up to {LIMITS['appThemes']} themes")
    themes = [_theme(item) for item in value]
    for key in ("id", "name"):
        if len({theme[key].lower() for theme in themes}) != len(themes):
            raise InputError(f"Theme {key}s must be unique")
    return themes
