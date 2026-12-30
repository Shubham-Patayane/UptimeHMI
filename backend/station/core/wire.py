"""JSON wire helpers shared by every backend module.

Browsers send and receive JSON, so values follow JSON's type model: a boolean is never a
number, NaN and Infinity are not valid input, and string lengths count UTF-16 code units
to agree with the limits the frontend enforces.
"""

import json
import math
import time
import unicodedata
from typing import Any

MAX_SAFE_INTEGER = 2**53 - 1
# The largest project document: 32 pages of max SVG markup and image data, plus translations.
SAVE_LIMIT = 32 * 1024 * 1024


class InputError(ValueError):
    """Invalid user input. The message is shown to the operator."""


def now() -> int:
    return time.time_ns() // 1_000_000


def _reject_constant(name: str) -> Any:
    raise ValueError(f"Invalid JSON constant {name}")


def loads(text: str | bytes) -> Any:
    return json.loads(text, parse_constant=_reject_constant)


def dumps(value: Any) -> str:
    return json.dumps(value, separators=(",", ":"), ensure_ascii=False, allow_nan=False)


def is_number(value: Any) -> bool:
    return isinstance(value, int | float) and not isinstance(value, bool)


def is_finite(value: Any) -> bool:
    return is_number(value) and math.isfinite(value)


def is_integer(value: Any) -> bool:
    return is_finite(value) and float(value).is_integer()


def is_safe_integer(value: Any) -> bool:
    return is_integer(value) and abs(value) <= MAX_SAFE_INTEGER


def type_of(value: Any) -> str:
    if isinstance(value, bool):
        return "boolean"
    if is_number(value):
        return "number"
    if isinstance(value, str):
        return "string"
    return "object" if value is not None else "null"


def same(a: Any, b: Any) -> bool:
    """Strict equality: true never equals 1."""
    return type_of(a) == type_of(b) and a == b


def text_length(value: str) -> int:
    return len(value.encode("utf-16-le")) // 2


def has_control(value: str) -> bool:
    return any(unicodedata.category(ch) == "Cc" for ch in value)


def field(record: Any, key: str) -> Any:
    return record.get(key) if isinstance(record, dict) else None


def display(value: Any) -> str:
    """Format a tag value for audit text: true, 44, 44.5."""
    if isinstance(value, bool):
        return "true" if value else "false"
    if isinstance(value, float) and value.is_integer():
        return str(int(value))
    return str(value)
