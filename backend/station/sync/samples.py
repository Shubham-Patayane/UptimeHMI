import re
from typing import Any

from station.core import wire

BATCH_SIZE = 64
# Station samples carry simulator, OPC and virtual tags; this sits above the 256 mapping cap.
SAMPLE_TAG_LIMIT = 512
_UUID4 = re.compile(r"[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}")
_TAG = re.compile(r"[a-zA-Z][\w-]{0,47}", re.ASCII)


def _valid_quality(quality: Any) -> bool:
    if not isinstance(quality, dict) or len(quality) > SAMPLE_TAG_LIMIT:
        return False
    for tag, mark in quality.items():
        if not isinstance(tag, str) or not _TAG.fullmatch(tag) or not isinstance(mark, dict):
            return False
        status, source_at, good, stale = (
            mark.get("status"),
            mark.get("sourceAt"),
            mark.get("good"),
            mark.get("stale"),
        )
        if (
            not isinstance(status, str)
            or len(status) > 64
            or wire.has_control(status)
            or not (source_at is None or (wire.is_safe_integer(source_at) and source_at >= 0))
            or not isinstance(good, bool)
            or not isinstance(stale, bool)
        ):
            return False
    return True


def _valid_sample(sample: Any) -> bool:
    if not isinstance(sample, dict) or set(sample) not in (
        {"id", "at", "values"},
        {"id", "at", "values", "quality"},
    ):
        return False
    sample_id, at, values = sample["id"], sample["at"], sample["values"]
    if (
        not isinstance(sample_id, str)
        or not _UUID4.fullmatch(sample_id)
        or not wire.is_safe_integer(at)
        or at < 0
        or at > 8_640_000_000_000_000
        or not isinstance(values, dict)
    ):
        return False
    if (
        "quality" in sample
        and sample["quality"] is not None
        and not _valid_quality(sample["quality"])
    ):
        return False
    return 0 < len(values) <= SAMPLE_TAG_LIMIT and all(
        isinstance(tag, str)
        and _TAG.fullmatch(tag)
        and (wire.is_finite(value) or isinstance(value, bool))
        for tag, value in values.items()
    )


def valid_batch(data: Any) -> bool:
    return isinstance(data, list) and 0 < len(data) <= BATCH_SIZE and all(map(_valid_sample, data))
