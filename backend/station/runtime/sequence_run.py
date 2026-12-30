"""The sequence this server runs: starting it, its writes, and the PLC connections it depends on."""

from collections.abc import Coroutine
from typing import TYPE_CHECKING, Any

from station.core.tags import find_tag
from station.core.wire import InputError, display
from station.opc.link_status import unreachable
from station.opc.mapping import role_may_write
from station.sequences.program import plc_tags
from station.sequences.runner import plc_link_problem, sequence_plc_write

if TYPE_CHECKING:
    from station.runtime.station import Station


def start_sequence(station: Station, user: dict[str, Any]) -> None:
    if station.takeover.offer:
        raise InputError("Continue or give up the interrupted sequence first")
    if station.sequence_host and not station.takeover.holding:
        raise InputError(
            f"Sequences of this project run on {station.sequence_host}. Start them on that PC."
        )
    mappings = station.field_tags()
    source = station.project["opc"]
    if used := plc_tags(station.project["program"], source["tags"]):
        status = station.opc_driver.status
        if status["state"] != "online":
            raise InputError("This sequence uses PLC tags. Connect OPC UA first.")
        if address := unreachable(source, status, used):
            raise InputError(f"This sequence uses tags of {address}, which is not connected.")
    polled = plc_tags(station.project["program"], station.modbus_source()["tags"])
    if polled and (missing := station.modbus.missing(polled)):
        raise InputError(f"This sequence uses Modbus tags. {missing} is not connected.")
    station.runner.start(station.project["program"], mappings)
    station.begin_run(user["name"], user["role"])
    station.journal.log(user["name"], "Started sequence", station.project["program"]["name"])


def sequence_write(
    station: Station, actor: str, role: str, tag_id: str, value: Any
) -> Coroutine[Any, Any, Any] | None:
    """One write of the running sequence, for the `role` that started it."""
    mapping = find_tag(tag_id, station.field_tags())
    if mapping is not None:
        if station.sequence_host and not station.takeover.holding:
            raise InputError("This server is not in control of the PLC")
        if not role_may_write(mapping, role):
            reason = f"{role} may not write {mapping['label']}"
            station.journal.log(
                actor,
                "PLC write rejected",
                f"{mapping['label']} ({mapping['id']}) · {reason}",
            )
            raise InputError(reason)
        link, _offline = station.link_for(mapping)
        return sequence_plc_write(
            link,
            mapping,
            value,
            station.project["program"]["name"],
            lambda action, detail: station.journal.log(actor, action, detail),
        )
    station.skid.write(tag_id, value)
    station.journal.log(actor, "Sequence write", f"{tag_id} → {display(value)}")
    return None


def sequence_link_problem(station: Station) -> str | None:
    """Why the running sequence cannot go on: a PLC it uses is gone."""
    mapped = {tag["id"] for tag in station.project["opc"]["tags"]}
    for link, tags in ((station.opc, mapped), *station.modbus.parts):
        if problem := plc_link_problem(link, station.runner, tags):
            return problem
    return None
