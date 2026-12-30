"""Writing to a PLC by hand or by preset: every check first, then the write, always one journal entry."""

from collections.abc import Coroutine
from typing import TYPE_CHECKING, Any

from station.core.tags import find_tag
from station.core.wire import InputError, display, is_finite, same, type_of
from station.opc import WriteFailed
from station.opc.mapping import role_may_write
from station.sequences.control import control_tags

if TYPE_CHECKING:
    from station.runtime.station import Station


def plc_write(
    station: Station,
    user: dict[str, Any],
    tag: dict[str, Any],
    value: Any,
    expected: Any,
    via: str = "",
) -> Coroutine[Any, Any, None]:
    """Every attempt leaves exactly one journal entry: rejected, failed or written. `via` names the preset
    that asked for the write."""
    actor = user["name"]
    subject = f"{tag['label']} ({tag['id']} · {tag['node']}){f' · {via}' if via else ''}"

    def reject(reason: str) -> InputError:
        station.journal.log(
            actor, "PLC write rejected", f"{subject}: {display(value)[:40]} · {reason}"
        )
        return InputError(reason)

    link, offline = station.link_for(tag)
    status = link.status
    current = station.values.get(tag["id"])
    if user["role"] == "viewer":
        raise reject("Read-only account")
    if not role_may_write(tag, user["role"]):
        raise reject(f"{user['role']} may not write {tag['label']}")
    if station.runner.state["status"] == "running":
        raise reject("Stop the sequence before making changes")
    if lock := station.plc_lock:
        raise reject(lock)
    if tag["id"] in control_tags(station.project.get("takeover")):
        raise reject(f"{tag['label']} is reserved for server takeover")
    if not tag["writable"]:
        raise reject(
            f"{tag['label']} is read-only. An engineer can allow HMI writes on PLC connection."
        )
    if status["state"] != "online":
        raise reject(offline)
    if tag["id"] in status.get("faults", {}) or current is None:
        raise reject(f"No valid PLC reading for {tag['label']}")
    if type_of(value) != tag["type"] or (tag["type"] == "number" and not is_finite(value)):
        raise reject(f"Expected {tag['type']} for {tag['label']}")
    if tag["type"] == "number" and not tag["min"] <= value <= tag["max"]:
        raise reject(
            f"{tag['label']} must be between {display(tag['min'])} and {display(tag['max'])}"
        )
    if not same(current, expected):
        raise reject("Tag changed on another panel. Check and retry.")
    detail = f"{subject}: {display(current)} → {display(value)}"

    async def send() -> None:
        try:
            actual = await link.write(tag["id"], value)
        except WriteFailed as error:
            station.journal.log(actor, f"PLC write failed: {error}", detail)
            raise InputError(f"PLC write failed: {error}") from None
        except InputError as error:
            station.journal.log(actor, "PLC write rejected", f"{detail} · {error}")
            raise
        readback = "read-back pending" if actual is None else f"PLC reads {display(actual)}"
        station.journal.log(actor, "PLC write", f"{detail} · {readback}")

    return send()


def apply_preset(
    station: Station, user: dict[str, Any], preset: dict[str, Any]
) -> Coroutine[Any, Any, None] | None:
    """Every PLC value passes the manual write checks before any is sent, so a refused preset writes nothing.
    A write that fails at the PLC does not stop the rest; the failures are reported together."""
    actor, name = user["name"], preset["name"]
    values = station.values
    sends: list[Coroutine[Any, Any, None]] = []
    try:
        for tag_id, value in preset.get("values", {}).items():
            mapping = find_tag(tag_id, station.field_tags())
            if mapping is None:
                raise InputError(f"{tag_id} is no longer mapped")
            sends.append(
                plc_write(station, user, mapping, value, values.get(tag_id), f"preset:{name}")
            )
    except InputError as error:
        for send in sends:
            send.close()
        station.journal.log(actor, "Preset not loaded", f"{name} · {error}")
        raise InputError(f"{name} not loaded: {error}") from None
    if "target" in preset:
        station.skid.write("speed", preset["speed"])
        station.skid.write("target", preset["target"])
        detail = f"{name} · target {display(preset['target'])}% · speed {display(preset['speed'])}%"
        station.journal.log(actor, "Applied preset", detail)
    if not sends:
        return None

    async def load() -> None:
        failed: list[str] = []
        for send in sends:
            try:
                await send
            except InputError as error:
                failed.append(str(error))
        written = len(sends) - len(failed)
        station.journal.log(
            actor, "Loaded preset", f"{name} · {written} of {len(sends)} PLC values written"
        )
        if failed:
            raise InputError(
                f"{name}: {len(failed)} of {len(sends)} PLC writes failed · {failed[0]}"
            )

    return load()
