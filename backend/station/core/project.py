from typing import Any

from station.alarms import TANK_ALARMS, parse_alarms
from station.automation.script_rules import parse_scripts
from station.automation.virtual_tags import parse_virtual_tags, virtual_signals
from station.core.shared_tags import parse_shared_tags, parse_shares, shared_signals
from station.core.tags import TAGS, find_tag, validate_write
from station.core.themes import parse_themes
from station.core.wire import (
    SAVE_LIMIT,
    InputError,
    display,
    dumps,
    field,
    has_control,
    is_finite,
    text_length,
    type_of,
)
from station.opc.mapping import empty_source, parse_source
from station.opc.modbus import parse_modbus
from station.reports import parse_reports
from station.sequences.control import control_tags, parse_takeover
from station.sequences.program import DEFAULT_PROGRAM, parse_program
from station.widgets.screens import DEFAULT_LAYOUT, parse_layout

DEMO_PROJECT: dict[str, Any] = {
    "name": "Water transfer skid",
    "alarms": TANK_ALARMS,
    "opc": empty_source(),
    "layout": DEFAULT_LAYOUT,
    "program": DEFAULT_PROGRAM,
    "recipes": [
        {"name": "Standard transfer", "target": 68, "speed": 70},
        {"name": "Low flow", "target": 45, "speed": 35},
        {"name": "High level test", "target": 90, "speed": 95},
    ],
}


def _name(value: Any) -> str:
    if (
        not isinstance(value, str)
        or not value.strip()
        or text_length(value) > 48
        or has_control(value)
    ):
        raise InputError("Names must contain 1–48 printable characters")
    return value.strip()


# Presets saved before PLC values existed carry only the simulator's target and speed.
def _preset(preset: Any, mappings: list[dict[str, Any]]) -> dict[str, Any]:
    if not isinstance(preset, dict):
        raise InputError("Invalid preset")
    label = _name(preset.get("name"))
    simulated = "target" in preset or "speed" in preset
    if simulated:
        validate_write("target", preset.get("target"))
        validate_write("speed", preset.get("speed"))
    raw = preset.get("values", {})
    if not isinstance(raw, dict):
        raise InputError(f"Preset {label}: PLC values must be an object")
    values: dict[str, Any] = {}
    for tag_id, value in raw.items():
        mapping = find_tag(tag_id, mappings)
        if not mapping or not mapping["writable"]:
            raise InputError(f"Preset {label}: {tag_id} is not a writable PLC tag")
        if type_of(value) != mapping["type"] or (
            mapping["type"] == "number" and not is_finite(value)
        ):
            raise InputError(f"Preset {label}: expected {mapping['type']} for {mapping['label']}")
        if mapping["type"] == "number" and not mapping["min"] <= value <= mapping["max"]:
            raise InputError(
                f"Preset {label}: {mapping['label']} must be between "
                f"{display(mapping['min'])} and {display(mapping['max'])}"
            )
        values[tag_id] = value
    if not simulated and not values:
        raise InputError(f"Preset {label} needs simulator settings or PLC values")
    return {
        "name": label,
        **({"target": preset["target"], "speed": preset["speed"]} if simulated else {}),
        **({"values": values} if values else {}),
    }


def _script_writes(actions: list[dict[str, Any]]) -> set[str]:
    written: set[str] = set()
    for action in actions:
        if action["kind"] == "write":
            written.add(action["tag"])
        elif action["kind"] == "if":
            written |= _script_writes(action["do"]) | _script_writes(action["else"])
    return written


def _keep_apart(project: dict[str, Any], reserved: set[str]) -> None:
    """Nothing a person or a sequence does may write the tags that decide who is in control."""
    written = {step["tag"] for step in project["program"]["steps"] if step["kind"] == "write"}
    for preset in project["recipes"]:
        written |= set(preset.get("values", {}))
    for script in project["scripts"]:
        written |= _script_writes(script["actions"])
    if used := sorted(written & reserved):
        raise InputError(f"{used[0]} is reserved for server takeover and cannot be written")


def own_signals(project: dict[str, Any]) -> list[dict[str, Any]]:
    """The tags that belong to a project itself: simulator, PLC and calculated ones."""
    return [
        *TAGS,
        *project["opc"]["tags"],
        *(project.get("modbus") or {}).get("tags", []),
        *virtual_signals(project["virtualTags"]),
    ]


def parse_project(value: Any) -> dict[str, Any]:
    """Validate a complete project. A missing alarms field receives the default tank rules."""
    presets = field(value, "recipes")
    if not isinstance(presets, list) or len(presets) > 32:
        raise InputError("Expected a project with up to 32 presets")
    opc = parse_source(value["opc"] if "opc" in value else empty_source())
    # Projects saved before Modbus existed omit the field and keep OPC UA only.
    modbus = parse_modbus(value["modbus"]) if "modbus" in value else None
    mapped = [*opc["tags"], *(modbus["tags"] if modbus else [])]
    parsed_presets = [_preset(preset, mapped) for preset in presets]
    if len({preset["name"].lower() for preset in parsed_presets}) != len(parsed_presets):
        raise InputError("Preset names must be unique")
    # Projects that use no tag of another project omit the field.
    shared_tags = parse_shared_tags(value["sharedTags"] if "sharedTags" in value else [])
    given = [*TAGS, *mapped, *shared_signals(shared_tags)]
    # Projects saved before virtual tags and scripts existed have none.
    virtual_tags = parse_virtual_tags(value["virtualTags"] if "virtualTags" in value else [], given)
    signals = [*given, *virtual_signals(virtual_tags)]
    scripts = parse_scripts(value["scripts"] if "scripts" in value else [], signals)
    layout = parse_layout(value.get("layout"), signals)
    alarms = parse_alarms(value["alarms"] if "alarms" in value else TANK_ALARMS, signals)
    # Projects saved before reports existed have none.
    reports = parse_reports(value["reports"] if "reports" in value else [], signals)
    parsed = {
        "name": _name(value.get("name")),
        "layout": layout,
        "program": parse_program(value.get("program"), mapped),
        "recipes": parsed_presets,
        "opc": opc,
        "alarms": alarms,
        "reports": reports,
        "virtualTags": virtual_tags,
        "scripts": scripts,
    }
    if modbus is not None:
        parsed["modbus"] = modbus
    if shared_tags:
        parsed["sharedTags"] = shared_tags
    if shares := parse_shares(value["shares"] if "shares" in value else [], own_signals(parsed)):
        parsed["shares"] = shares
    # Projects whose server does not take over from a client PC omit the field.
    if takeover := parse_takeover(value.get("takeover"), opc["tags"]):
        parsed["takeover"] = takeover
        _keep_apart(parsed, control_tags(takeover))
    # Projects without their own app themes stay as they were.
    if themes := parse_themes(value["themes"] if "themes" in value else []):
        parsed["themes"] = themes
    # Leave room for the save command wrapper around the project JSON.
    if len(dumps(parsed).encode("utf-8")) > SAVE_LIMIT - 256:
        raise InputError("Project is too large to save")
    return parsed
