"""What a project's scripts may do: who arms or runs them, and the checks on every value they write."""

from collections.abc import Coroutine
from typing import TYPE_CHECKING, Any

from station.automation.virtual_tags import is_virtual
from station.core.shared_tags import is_shared
from station.core.tags import find_tag, validate_write
from station.core.wire import InputError, display
from station.opc.mapping import role_may_write
from station.sequences.runner import sequence_plc_write

if TYPE_CHECKING:
    from station.runtime.station import Station


def can_arm_scripts(user: dict[str, Any]) -> bool:
    """Scripts act on equipment unattended: only admins (or the single local user) enable or run them."""
    return user["role"] == "admin" or bool(user.get("local"))


def script_write(
    station: Station, name: str, tag_id: str, value: Any
) -> Coroutine[Any, Any, Any] | None:
    """A script's write, under the rules of a sequence write plus the PLC write lock. Every attempt
    leaves one journal entry by `script:<name>`: rejected, failed or written."""
    actor = f"script:{name}"

    def reject(reason: str) -> InputError:
        shown = "unavailable" if value is None else display(value)[:40]
        station.journal.log(actor, "Script write rejected", f"{tag_id} → {shown} · {reason}")
        return InputError(reason)

    if value is None:
        raise reject("The value expression has no valid result")
    if station.runner.running:
        raise reject("Stop the sequence before making changes")
    if is_virtual(tag_id):
        raise reject("Virtual tags are read-only")
    if is_shared(tag_id):
        raise reject("Tags of other projects are read-only")
    mapping = find_tag(tag_id, station.field_tags())
    if mapping is not None:
        if lock := station.plc_lock:
            raise reject(lock)
        if not role_may_write(mapping, "admin"):
            raise reject(f"admin may not write {mapping['label']}")
        link, _offline = station.link_for(mapping)
        return sequence_plc_write(
            link,
            mapping,
            value,
            name,
            lambda action, detail: station.journal.log(actor, action, detail),
            "Script",
        )
    try:
        validate_write(tag_id, value)
    except InputError as error:
        raise reject(str(error)) from None
    station.skid.write(tag_id, value)
    station.journal.log(actor, "Script write", f"{tag_id} → {display(value)}")
    return None


def _script(station: Station, user: dict[str, Any], script_id: Any) -> dict[str, Any]:
    if not can_arm_scripts(user):
        raise InputError("Admin access required")
    script = next((item for item in station.project["scripts"] if item["id"] == script_id), None)
    if script is None:
        raise InputError("Unknown script")
    return script


def run_script(station: Station, user: dict[str, Any], script_id: Any) -> None:
    """Run a script's actions once now, enabled or not, ignoring its trigger and condition."""
    script = _script(station, user, script_id)
    if elsewhere := station.scripts_elsewhere:
        raise InputError(f"{elsewhere} runs the scripts of this project now")
    station.scripts.run_now(script)
    station.journal.log(user["name"], "Ran script", script["name"])


def set_script_enabled(
    station: Station, user: dict[str, Any], script_id: Any, enabled: Any
) -> None:
    script = _script(station, user, script_id)
    if not isinstance(enabled, bool):
        raise InputError("Expected enabled to be true or false")
    if script["enabled"] == enabled:
        return
    project = station.project
    following = {
        **project,
        "scripts": [
            {**item, "enabled": enabled} if item is script else item for item in project["scripts"]
        ],
    }
    station.journal.publish(project, following, user["name"], station.values)
    station.replace_project(following)
    station.journal.log(
        user["name"], "Enabled script" if enabled else "Disabled script", script["name"]
    )
