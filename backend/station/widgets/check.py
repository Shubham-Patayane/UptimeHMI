"""Field checks used by the layout parser."""

from typing import Any

from station.core.wire import InputError, has_control, is_integer, text_length
from station.widgets.schema import ID_PATTERN


def exact_keys(value: Any, keys: list[str]) -> dict[str, Any]:
    if not isinstance(value, dict) or set(value) != set(keys):
        raise InputError(f"Expected fields: {', '.join(keys)}")
    return value


def label_text(value: Any, field_name: str, limit: int) -> str:
    if (
        not isinstance(value, str)
        or text_length(value) > limit
        or not value.strip()
        or has_control(value)
    ):
        raise InputError(f"{field_name} must contain 1–{limit} printable characters")
    return value.strip()


def unique_id(value: Any, seen: set[str]) -> str:
    if not isinstance(value, str) or not ID_PATTERN.fullmatch(value) or value in seen:
        raise InputError("Invalid or duplicate ID")
    seen.add(value)
    return value


def whole(value: Any, low: int, high: int, message: str) -> int:
    if not is_integer(value) or not low <= value <= high:
        raise InputError(message)
    return int(value)


def coordinate(value: Any) -> int:
    return whole(value, 0, 100, "Diagram positions must be whole numbers from 0 to 100")


def pick(options: tuple[str, ...], value: Any, field_name: str) -> str:
    if not isinstance(value, str) or value not in options:
        raise InputError(f"{field_name} must be {', '.join(options)}")
    return value


def page_target(value: Any, message: str) -> str:
    if not isinstance(value, str) or (value != "" and not ID_PATTERN.fullmatch(value)):
        raise InputError(message)
    return value
