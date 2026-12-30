"""Values an OPC UA server pushes, shown at once instead of at the next refresh."""

from typing import Any

from asyncua import ua

from station.core import wire
from station.opc.values import _mark, _scalar


def store(link: Any, tag_id: str, data: ua.DataValue) -> None:
    """Keep the newer of two values; a notification queued before a write must not undo its read-back."""
    held = link._latest.get(tag_id)
    if held is None or held.SourceTimestamp is None or data.SourceTimestamp is None:
        link._latest[tag_id] = data
    elif data.SourceTimestamp >= held.SourceTimestamp:
        link._latest[tag_id] = data
    else:
        return
    _apply(link, tag_id)


def _apply(link: Any, tag_id: str) -> None:
    """Turn a pushed value into a live reading without waiting for the 1 s refresh."""
    source = link._source
    if source is None or link._health.get("state") not in ("online", "connecting"):
        return
    tag = next((item for item in source["tags"] if item["id"] == tag_id), None)
    if tag is None:
        return
    held = link._latest.get(tag_id)
    value = None if held is None else _scalar(held)
    mark = _mark(held, tag, value)
    link._quality = {**link._quality, tag_id: mark}
    faults = dict(link._health.get("faults") or {})
    if value is not None and wire.type_of(value) == tag["type"]:
        link._readings = {**link._readings, tag_id: value}
        faults.pop(tag_id, None)
    else:
        readings = dict(link._readings)
        readings.pop(tag_id, None)
        link._readings = readings
        faults[tag_id] = mark["status"]
    if link._health.get("state") == "online":
        link._health = {**link._health, "faults": faults, "lastRead": wire.now()}
