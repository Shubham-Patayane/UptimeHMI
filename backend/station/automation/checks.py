"""Limits and checks that calculated tags and scripts share."""

from collections.abc import Callable
from typing import Any

from station.core.expressions import Expression, ExpressionError, parse_expression
from station.core.wire import InputError, has_control, text_length

LIMITS = {
    "tags": 64,
    "scripts": 32,
    "actions": 16,
    "depth": 3,
    "expression": 300,
    "message": 120,
    "delay": 60_000,
    "interval": 86_400,
    "decimals": 6,
}


type Known = Callable[[str], bool]


_MAX_SAFE = 2**53 - 1


def is_printable(value: Any, maximum: int) -> bool:
    return (
        isinstance(value, str)
        and len(value.strip()) >= 1
        and text_length(value) <= maximum
        and not has_control(value)
    )


def checked_expression(value: Any, known: Known, subject: str) -> Expression:
    if (
        not isinstance(value, str)
        or text_length(value) > LIMITS["expression"]
        or has_control(value)
    ):
        raise InputError(
            f"{subject}: use an expression of up to {LIMITS['expression']} printable characters"
        )
    try:
        parsed = parse_expression(value)
    except ExpressionError as error:
        raise InputError(f"{subject}: {error}") from None
    except RecursionError:
        raise InputError(f"{subject}: Invalid expression") from None
    unknown = next((ref for ref in parsed.refs if not known(ref)), None)
    if unknown is not None:
        raise InputError(f"{subject}: unknown tag {unknown}")
    return parsed


def plain_number(value: float) -> int | float:
    return int(value) if value.is_integer() and abs(value) <= _MAX_SAFE else value
