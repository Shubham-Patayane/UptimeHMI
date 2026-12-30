"""The PLCs of a project as the system map shows them: name, address, state and number of tags."""

from collections import Counter
from typing import Any

from station.opc.mapping import plc_label, source_endpoints, tag_endpoint


def plc_list(
    project: dict[str, Any],
    opc: dict[str, Any] | None = None,
    modbus: dict[str, Any] | None = None,
) -> list[dict[str, Any]]:
    """Every PLC the project uses. `opc` and `modbus` are the live statuses; a stopped project has none."""
    return [*_opc(project["opc"], opc), *_modbus(project.get("modbus"), modbus)]


def _opc(source: dict[str, Any], status: dict[str, Any] | None) -> list[dict[str, Any]]:
    tags = Counter(tag_endpoint(tag, source["endpoint"]) for tag in source["tags"])
    # With one PLC the status is its own; with several it holds one for each address.
    each = (status or {}).get("plcs") or {source["endpoint"]: status}
    listed = []
    for address in source_endpoints(source):
        state = _state(each.get(address))
        # Every new project names the simulated PLC; it counts once something is read from it.
        if tags[address] or state != "off" or address in (source.get("names") or {}):
            name = plc_label(source, address).removeprefix("opc.tcp://")
            listed.append(_plc("opc", name, address, state, tags[address]))
    return listed


def _modbus(source: dict[str, Any] | None, status: dict[str, Any] | None) -> list[dict[str, Any]]:
    if not source:
        return []
    tags = Counter(tag["device"] for tag in source["tags"])
    each = (status or {}).get("devices") or {}
    return [
        _plc(
            "modbus",
            device["name"],
            f"{device['host']}:{device['port']}",
            _state(each.get(device["id"])),
            tags[device["id"]],
        )
        for device in source["devices"]
    ]


def _state(status: dict[str, Any] | None) -> str:
    return status["state"] if status else "off"


def _plc(kind: str, name: str, address: str, state: str, tags: int) -> dict[str, Any]:
    return {"kind": kind, "name": name, "address": address, "state": state, "tags": tags}
