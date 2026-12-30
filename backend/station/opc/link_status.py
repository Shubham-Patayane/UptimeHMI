"""The status a PLC connection reports: its state, a message, the last read and the faults per tag."""

from typing import Any

from station.opc.mapping import plc_label, tag_endpoint


def offline() -> dict[str, Any]:
    return {"state": "off", "message": "Disconnected", "lastRead": None, "faults": {}}


def merged_status(
    parts: list[tuple[str, dict[str, Any], set[str]]], source: dict[str, Any] | None = None
) -> dict[str, Any]:
    """One status for several PLCs, each given as its address, its status and the IDs of its tags.

    Online while any PLC answers: only the tags of the others are faulted. `plcs` tells them apart.
    `source` holds the names of the PLCs.
    """
    online = [status for _, status, _ in parts if status["state"] == "online"]
    faults: dict[str, str] = {}
    for _, status, tags in parts:
        if status["state"] == "online":
            faults.update(status["faults"])
        elif online:
            faults.update(dict.fromkeys(tags, status["message"]))
    if online:
        state, message = "online", "Connected"
        if len(online) < len(parts):
            message = f"{len(online)} of {len(parts)} PLCs connected"
    else:
        order = ("retrying", "connecting", "off")
        address, status, _ = min(parts, key=lambda part: order.index(part[1]["state"]))
        state = status["state"]
        message = (
            f"{plc_label(source or {}, address)}: {status['message']}"
            if state == "retrying"
            else status["message"]
        )
    return {
        "state": state,
        "message": message,
        "lastRead": max((status["lastRead"] for status in online), default=None),
        "faults": faults,
        "plcs": {
            address: {key: status[key] for key in ("state", "message", "lastRead")}
            for address, status, _ in parts
        },
    }


def unreachable(source: dict[str, Any], status: dict[str, Any], tags: set[str]) -> str | None:
    """The name or address of a PLC that serves one of `tags` and does not answer now."""
    plcs = status.get("plcs") or {}
    if not plcs:
        return None
    for tag in source["tags"]:
        address = tag_endpoint(tag, source["endpoint"])
        if tag["id"] in tags and plcs.get(address, status)["state"] != "online":
            return plc_label(source, address)
    return None
