"""The live value and quality of every tag of a project, from all its sources."""

from typing import TYPE_CHECKING, Any

from station.automation.virtual_tags import evaluate_virtual
from station.core.wire import now

if TYPE_CHECKING:
    from station.runtime.station import Station


def live_values(station: Station) -> dict[str, Any]:
    """Every tag with a valid value now: simulator, OPC UA, Modbus, tags of other projects, then the
    virtual tags made from them."""
    values = dict(station.skid.values)
    status = station.opc_driver.status
    if status["state"] == "online":
        readings = station.opc_driver.values
        for tag in station.project["opc"]["tags"]:
            if tag["id"] not in status["faults"] and tag["id"] in readings:
                values[tag["id"]] = readings[tag["id"]]
    readings = station.modbus.values
    for tag in station.modbus_source()["tags"]:
        if tag["id"] in readings:
            values[tag["id"]] = readings[tag["id"]]
    values.update(station.shared.values(station.project.get("sharedTags") or []))
    values.update(evaluate_virtual(station.project["virtualTags"], values))
    return values


def live_quality(station: Station) -> dict[str, Any]:
    """How far each tag can be trusted: status, source time, good and stale."""
    stamped = station.skid.stamped
    marks = {
        tag: {"status": "Good", "sourceAt": stamped, "good": True, "stale": False}
        for tag in station.skid.values
    }
    status = station.opc_driver.status
    if status["state"] == "online":
        marks.update(station.opc_driver.quality)
    elif station.project["opc"]["tags"]:
        for tag in station.project["opc"]["tags"]:
            marks[tag["id"]] = {
                "status": status["message"] or "Disconnected",
                "sourceAt": None,
                "good": False,
                "stale": status["state"] == "retrying",
            }
    polled = station.modbus.quality
    for tag in station.modbus_source()["tags"]:
        marks[tag["id"]] = polled.get(tag["id"]) or {
            "status": "Disconnected",
            "sourceAt": None,
            "good": False,
            "stale": False,
        }
    marks.update(station.shared.quality(station.project.get("sharedTags") or []))
    at = now()
    values = station.values
    for tag in station.project["virtualTags"]:
        value = values.get(tag["id"])
        marks[tag["id"]] = {
            "status": "Good" if value is not None else "Unavailable",
            "sourceAt": at,
            "good": value is not None,
            "stale": False,
        }
    return marks
