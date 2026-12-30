"""Virtual (calculated) tags. With the script modules beside it, the twin of `virtual.ts` in the model package.

Virtual tags are evaluated from the current values whenever the station reads them; an input
that is missing, faulted or of the wrong type makes the tag unavailable (absent), never 0.
"""

import math
import re
from functools import lru_cache
from typing import Any

from station.automation.checks import LIMITS, Known, checked_expression, is_printable, plain_number
from station.core.expressions import ExpressionError, evaluate_parsed, parse_expression
from station.core.wire import InputError, field, has_control, is_finite, is_integer, text_length

_ID = re.compile(r"calc_[A-Za-z0-9_]{1,39}", re.ASCII)


def is_virtual(tag_id: str) -> bool:
    return tag_id.startswith("calc_")


def _virtual(tag: dict[str, Any], known: Known) -> dict[str, Any]:
    tag_id, label, unit, kind = tag["id"], tag.get("label"), tag.get("unit"), tag.get("type")
    if (
        not is_printable(label, 48)
        or not isinstance(unit, str)
        or text_length(unit) > 16
        or has_control(unit)
    ):
        raise InputError(f"{tag_id}: invalid label or unit")
    if kind not in ("number", "boolean"):
        raise InputError(f"{tag_id}: choose number or boolean")
    low, high = tag.get("min"), tag.get("max")
    if kind == "boolean":
        low, high = 0, 1
    elif not is_finite(low) or not is_finite(high) or low >= high or not is_finite(high - low):
        raise InputError(f"{tag_id}: enter a valid display range: minimum below maximum")
    checked_expression(tag.get("expression"), known, tag_id)
    result = {
        "id": tag_id,
        "label": label.strip(),
        "unit": unit.strip(),
        "type": kind,
        "min": low,
        "max": high,
        "expression": tag["expression"],
    }
    if "decimals" in tag:
        decimals = tag["decimals"]
        if kind != "number" or not is_integer(decimals) or not 0 <= decimals <= LIMITS["decimals"]:
            raise InputError(
                f"{tag_id}: decimals must be a whole number from 0 to {LIMITS['decimals']} on a numeric tag"
            )
        result["decimals"] = int(decimals)
    return result


@lru_cache(maxsize=64)
def _order(definitions: tuple[tuple[str, str], ...]) -> tuple[str, ...]:
    """IDs in an order where every virtual tag follows the virtual tags it reads. Raises on a cycle."""
    refs = {tag_id: parse_expression(expression).refs for tag_id, expression in definitions}
    state: dict[str, str] = {}
    order: list[str] = []

    def visit(tag_id: str, path: list[str]) -> None:
        if state.get(tag_id) == "done":
            return
        if state.get(tag_id) == "visiting":
            loop = [*path[path.index(tag_id) :], tag_id]
            raise InputError(f"Virtual tags read each other in a cycle: {' → '.join(loop)}")
        state[tag_id] = "visiting"
        for ref in refs[tag_id]:
            if ref in refs:
                visit(ref, [*path, tag_id])
        state[tag_id] = "done"
        order.append(tag_id)

    for tag_id, _ in definitions:
        visit(tag_id, [])
    return tuple(order)


def _definitions(tags: list[dict[str, Any]]) -> tuple[tuple[str, str], ...]:
    return tuple((tag["id"], tag["expression"]) for tag in tags)


def parse_virtual_tags(value: Any, signals: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Virtual tags may read catalog `signals` and each other, never in a cycle."""
    if not isinstance(value, list) or len(value) > LIMITS["tags"]:
        raise InputError(f"Use up to {LIMITS['tags']} virtual tags")
    taken = {signal["id"] for signal in signals}
    ids: set[str] = set()
    for tag in value:
        tag_id = field(tag, "id")
        if (
            not isinstance(tag_id, str)
            or not _ID.fullmatch(tag_id)
            or tag_id in taken
            or tag_id in ids
        ):
            raise InputError("Virtual tags need unique IDs of the form calc_name")
        ids.add(tag_id)
    parsed = [_virtual(tag, lambda ref: ref in taken or ref in ids) for tag in value]
    _order(_definitions(parsed))
    return parsed


def virtual_value(tag: dict[str, Any], values: dict[str, Any]) -> int | float | bool | None:
    """One virtual tag's value, or None when an input is missing or the result has the wrong type."""
    try:
        parsed = parse_expression(tag["expression"])
    except ExpressionError, RecursionError:
        return None
    result = evaluate_parsed(parsed, values)
    if tag["type"] == "boolean":
        return result if isinstance(result, bool) else None
    if isinstance(result, bool) or not is_finite(result):
        return None
    if "decimals" in tag:
        scale = 10 ** tag["decimals"]
        result = math.floor(result * scale + 0.5) / scale
    return plain_number(float(result)) if math.isfinite(result) else None


def evaluate_virtual(tags: list[dict[str, Any]], values: dict[str, Any]) -> dict[str, Any]:
    """Values of every available virtual tag. An unavailable tag is absent, never 0."""
    by_id = {tag["id"]: tag for tag in tags}
    scope = {key: value for key, value in values.items() if key not in by_id}
    result: dict[str, Any] = {}
    for tag_id in _order(_definitions(tags)):
        value = virtual_value(by_id[tag_id], scope)
        if value is not None:
            scope[tag_id] = result[tag_id] = value
    return result


def virtual_signals(tags: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """The read-only catalog entries of virtual tags."""
    return [
        {
            "id": tag["id"],
            "label": tag["label"],
            "unit": tag["unit"],
            "type": tag["type"],
            "min": tag["min"],
            "max": tag["max"],
            "writable": False,
        }
        for tag in tags
    ]
