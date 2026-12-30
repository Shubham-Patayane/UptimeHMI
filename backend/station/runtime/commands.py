"""The commands a panel sends: write a tag, run a sequence, load a preset, handle an alarm, save the project."""

from collections.abc import Callable, Coroutine
from typing import TYPE_CHECKING, Any

from station.core.project import parse_project
from station.core.tags import find_tag, validate_write
from station.core.wire import InputError, display, dumps, is_integer, same
from station.opc.mapping import source_endpoints
from station.opc.modbus import empty_modbus
from station.runtime.plc_writes import apply_preset, plc_write
from station.runtime.scripts import can_arm_scripts
from station.runtime.sequence_run import start_sequence
from station.server.sessions import can_engineer

if TYPE_CHECKING:
    from station.runtime.station import Station


def run_command(
    station: Station, user: dict[str, Any], cmd: Any
) -> Coroutine[Any, Any, None] | None:
    """Apply a panel command. A PLC write is checked here and returned as a coroutine
    for the caller to await, so the station tick never waits on the network."""
    if isinstance(cmd, dict) and cmd.get("kind") == "write":
        mapping = find_tag(cmd.get("id"), station.field_tags())
        if mapping is not None:
            return plc_write(station, user, mapping, cmd.get("value"), cmd.get("expected"))
    if user["role"] == "viewer":
        raise InputError("Read-only account")
    if not isinstance(cmd, dict):
        raise InputError("Expected an action")
    kind = cmd.get("kind")
    if not isinstance(kind, str):
        kind = ""
    if action := _ANY_TIME.get(kind):
        return action(station, user, cmd)
    if station.runner.state["status"] == "running":
        raise InputError("Stop the sequence before making changes")
    if action := _WHILE_STOPPED.get(kind):
        return action(station, user, cmd)
    if cmd.get("revision") != station.config["revision"]:
        raise InputError("Project changed. Review the latest version and retry.")
    if action := _ON_THIS_REVISION.get(kind):
        return action(station, user, cmd)
    raise InputError("Unknown action")


def _connect_opc(station: Station, user: dict[str, Any], cmd: dict[str, Any]) -> None:
    if not can_engineer(user):
        raise InputError("Engineer access required")
    connect = cmd.get("connect")
    if cmd.get("revision") != station.config["revision"] or not isinstance(connect, bool):
        raise InputError("Review the current project first")
    if connect:
        station.opc_driver.connect(station.project["opc"])
    else:
        station.opc_driver.stop()
    action = "Requested OPC UA connection" if connect else "Disconnected OPC UA"
    station.journal.log(user["name"], action, " · ".join(source_endpoints(station.project["opc"])))


def _acknowledge(station: Station, user: dict[str, Any], cmd: dict[str, Any]) -> None:
    station.journal.acknowledge(cmd.get("id"), user["name"])


def _shelve(station: Station, user: dict[str, Any], cmd: dict[str, Any]) -> None:
    station.journal.shelve(
        station.project["alarms"],
        cmd.get("ruleId"),
        cmd.get("minutes"),
        cmd.get("reason"),
        user["name"],
    )


def _unshelve(station: Station, user: dict[str, Any], cmd: dict[str, Any]) -> None:
    station.journal.unshelve(cmd.get("ruleId"), user["name"])


def _stop(station: Station, user: dict[str, Any], cmd: dict[str, Any]) -> None:
    if station.runner.state["status"] != "running":
        raise InputError("No running sequence")
    station.stop_run()
    station.journal.log(user["name"], "Stopped sequence", station.project["program"]["name"])


def _takeover(station: Station, user: dict[str, Any], cmd: dict[str, Any]) -> None:
    if cmd.get("action") == "continue":
        return station.takeover.resume(user["name"], user["role"], "by an operator")
    if cmd.get("action") == "dismiss":
        return station.takeover.dismiss(user["name"])
    if cmd.get("action") == "return":
        return station.takeover.give_back(user["name"])
    raise InputError("Choose what the server should do")


def _write_simulator(station: Station, user: dict[str, Any], cmd: dict[str, Any]) -> None:
    tag_id, value, expected = cmd.get("id"), cmd.get("value"), cmd.get("expected")
    validate_write(tag_id, value)
    if not same(station.skid.values[tag_id], expected):
        raise InputError("Tag changed on another panel. Check and retry.")
    station.skid.write(tag_id, value)
    station.journal.log(
        user["name"], "Tag write", f"{tag_id}: {display(expected)} → {display(value)}"
    )


def _check_scripts(station: Station, user: dict[str, Any], following: dict[str, Any]) -> None:
    if not can_arm_scripts(user):
        armed = {script["id"]: script["enabled"] for script in station.project["scripts"]}
        if any(
            script["enabled"] != armed.get(script["id"], False) for script in following["scripts"]
        ):
            raise InputError("Admin access required to enable or disable scripts")


def _save(station: Station, user: dict[str, Any], cmd: dict[str, Any]) -> None:
    project = station.project
    if not can_engineer(user):
        raise InputError("Engineer access required")
    if station.client_side and user["name"] != "Server":
        raise InputError("Change the project on the server. This PC only holds a copy.")
    following = parse_project(cmd.get("project"))
    _check_scripts(station, user, following)
    # An existing PLC reading cannot be evaluated against a new mapping.
    same_source = all(
        dumps(project.get(key)) == dumps(following.get(key)) for key in ("opc", "modbus")
    )
    values = station.values if same_source else station.skid.values
    station.journal.publish(project, following, user["name"], values)
    station.opc_driver.update(following["opc"])
    held = following.get("modbus") or empty_modbus()
    station.modbus.update(held)
    station.replace_project(following)


def _start(station: Station, user: dict[str, Any], _: dict[str, Any]) -> None:
    start_sequence(station, user)


def _load_preset(
    station: Station, user: dict[str, Any], cmd: dict[str, Any]
) -> Coroutine[Any, Any, None] | None:
    index, presets = cmd.get("index"), station.project["recipes"]
    if not is_integer(index) or not 0 <= index < len(presets):
        raise InputError("Unknown preset")
    return apply_preset(station, user, presets[int(index)])


type _Action = Callable[[Station, dict[str, Any], dict[str, Any]], Coroutine[Any, Any, None] | None]

_ANY_TIME: dict[str, _Action] = {
    "opc": _connect_opc,
    "ack": _acknowledge,
    "shelve": _shelve,
    "unshelve": _unshelve,
    "stop": _stop,
}
_WHILE_STOPPED: dict[str, _Action] = {"takeover": _takeover, "write": _write_simulator}
# These act on what the panel showed, so they are refused when the project changed since.
_ON_THIS_REVISION: dict[str, _Action] = {
    "start": _start,
    "apply": _load_preset,
    "save": _save,
}
