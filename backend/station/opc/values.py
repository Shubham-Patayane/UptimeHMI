"""Encode, decode and monitor OPC UA values."""

from datetime import UTC
from typing import Any

from asyncua import ua

from station.core import wire
from station.core.wire import InputError, is_finite, is_integer, is_safe_integer

PUBLISH_MS = 100
_INTEGERS = {
    ua.VariantType.SByte: (-(2**7), 2**7 - 1),
    ua.VariantType.Byte: (0, 2**8 - 1),
    ua.VariantType.Int16: (-(2**15), 2**15 - 1),
    ua.VariantType.UInt16: (0, 2**16 - 1),
    ua.VariantType.Int32: (-(2**31), 2**31 - 1),
    ua.VariantType.UInt32: (0, 2**32 - 1),
    ua.VariantType.Int64: (-(2**63), 2**63 - 1),
    ua.VariantType.UInt64: (0, 2**64 - 1),
}
_FLOAT32_MAX = 3.4028234663852886e38
_NUMERIC = {*_INTEGERS, ua.VariantType.Float, ua.VariantType.Double}


def _scalar(data: ua.DataValue) -> bool | int | float | None:
    variant = data.Value
    if not data.StatusCode.is_good() or variant is None or variant.is_array:
        return None
    if variant.VariantType == ua.VariantType.Boolean and isinstance(variant.Value, bool):
        return variant.Value
    # 64-bit integers beyond 2^53 would silently lose precision in the browser.
    if (
        variant.VariantType in _NUMERIC
        and is_finite(variant.Value)
        and (variant.VariantType not in _INTEGERS or is_safe_integer(variant.Value))
    ):
        return variant.Value
    return None


def to_variant(kind: ua.VariantType, value: Any) -> ua.Variant:
    """Encode a JSON value as the node's own DataType, or refuse. Never round or clamp."""
    if kind == ua.VariantType.Boolean:
        if isinstance(value, bool):
            return ua.Variant(value, kind)
    elif kind in _INTEGERS:
        if is_integer(value):
            low, high = _INTEGERS[kind]
            if not low <= value <= high:
                raise InputError(f"The PLC node holds {kind.name}: use {low} to {high}")
            return ua.Variant(int(value), kind)
        if is_finite(value):
            raise InputError(f"The PLC node holds {kind.name}: enter a whole number")
    elif kind == ua.VariantType.Float:
        if is_finite(value) and abs(value) <= _FLOAT32_MAX:
            return ua.Variant(float(value), kind)
    elif kind == ua.VariantType.Double:
        if is_finite(value):
            return ua.Variant(float(value), kind)
    else:
        raise InputError(f"The PLC node holds {kind.name}, which HMI writes do not support")
    raise InputError(f"The PLC node holds {kind.name}: value does not fit")


def _read_request(nodes: list[str]) -> ua.ReadParameters:
    params = ua.ReadParameters()
    params.MaxAge = 0
    params.NodesToRead = [
        ua.ReadValueId(NodeId=ua.NodeId.from_string(node), AttributeId=ua.AttributeIds.Value)
        for node in nodes
    ]
    return params


def _stamp(data: ua.DataValue) -> int | None:
    stamp = data.SourceTimestamp or data.ServerTimestamp
    if stamp is None:
        return None
    if stamp.tzinfo is None:
        stamp = stamp.replace(tzinfo=UTC)
    return int(stamp.timestamp() * 1000)


def _mark(held: ua.DataValue | None, tag: dict[str, Any], value: Any) -> dict[str, Any]:
    good = held is not None and value is not None and wire.type_of(value) == tag["type"]
    status = "Missing" if held is None else held.StatusCode.name
    if held is not None and held.StatusCode.is_good() and not good:
        status = "Unsupported or mismatched type"
    return {
        "status": status,
        "sourceAt": None if held is None else _stamp(held),
        "good": good,
        "stale": False,
    }


def _decode(
    tags: list[dict[str, Any]], data: dict[str, ua.DataValue]
) -> tuple[dict[str, Any], dict[str, str], dict[str, Any]]:
    readings: dict[str, Any] = {}
    faults: dict[str, str] = {}
    quality: dict[str, Any] = {}
    for tag in tags:
        held = data.get(tag["id"])
        value = None if held is None else _scalar(held)
        quality[tag["id"]] = _mark(held, tag, value)
        if held is None:
            faults[tag["id"]] = "Missing"
        elif value is not None and wire.type_of(value) == tag["type"]:
            readings[tag["id"]] = value
        else:
            faults[tag["id"]] = quality[tag["id"]]["status"]
    return readings, faults, quality


def _monitor(
    handle: int, tag: dict[str, Any], interval: int = PUBLISH_MS
) -> ua.MonitoredItemCreateRequest:
    params = ua.MonitoringParameters(
        ClientHandle=handle, SamplingInterval=interval, QueueSize=1, DiscardOldest=True
    )
    if tag.get("deadband"):
        params.Filter = ua.DataChangeFilter(
            Trigger=ua.DataChangeTrigger.StatusValue,
            DeadbandType=ua.DeadbandType.Absolute,
            DeadbandValue=float(tag["deadband"]),
        )
    return ua.MonitoredItemCreateRequest(
        ItemToMonitor=ua.ReadValueId(
            NodeId=ua.NodeId.from_string(tag["node"]), AttributeId=ua.AttributeIds.Value
        ),
        MonitoringMode=ua.MonitoringMode.Reporting,
        RequestedParameters=params,
    )
