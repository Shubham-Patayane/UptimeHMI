"""Validated OPC UA endpoints, NodeIds and tag mappings (read-only unless `writable` is set)."""

import re
from typing import Any

from station.core.wire import InputError, field, has_control, is_finite, is_integer, text_length

DEMO_ENDPOINT = "opc.tcp://127.0.0.1:4848/uptimehmi"
# The simulated PLC on this computer: always approved and the only endpoint used without security.
DEMO_ENDPOINTS = (DEMO_ENDPOINT,)
TAG_LIMIT = 256
MAX_DECIMALS = 6
WRITE_ROLES = ("operator", "engineer", "admin")
# One project may talk to the primary endpoint plus this many extra PLCs.
EXTRA_ENDPOINTS = 16
PLC_NAME_LIMIT = 40


def role_may_write(tag: dict[str, Any], role: str) -> bool:
    allowed = tag.get("writeRoles")
    return allowed is None or role in allowed


_ENDPOINT = re.compile(r"opc\.tcp://[a-zA-Z0-9.-]+:\d{1,5}(?:/[\w./-]*)?", re.ASCII)
_NODE = re.compile(
    r"(?:ns=\d{1,5};)?(?:s=.+|i=\d{1,10}|g=[a-fA-F0-9]{8}(?:-[a-fA-F0-9]{4}){3}-[a-fA-F0-9]{12})"
)
_NODE_PARTS = re.compile(r"(?:ns=(\d+);)?(?:i=(\d+))?")
_TAG_ID = re.compile(r"ua_[\w-]{1,40}", re.ASCII)


def empty_source() -> dict[str, Any]:
    return {"endpoint": DEMO_ENDPOINT, "tags": []}


def endpoint_url(value: Any) -> str:
    if not isinstance(value, str) or len(value) > 256 or not _ENDPOINT.fullmatch(value):
        raise InputError("Use opc.tcp://host:port/path without credentials")
    port = int(value.split(":")[2].split("/")[0])
    if port < 1 or port > 65535:
        raise InputError("Invalid OPC UA port")
    return value


def node_id(value: Any) -> str:
    if (
        not isinstance(value, str)
        or text_length(value) > 256
        or has_control(value)
        or not _NODE.fullmatch(value)
    ):
        raise InputError("Use a string, numeric or GUID NodeId, e.g. ns=1;s=Pressure")
    namespace, numeric = _NODE_PARTS.match(value).groups()  # type: ignore[union-attr]
    if int(namespace or 0) > 65535 or int(numeric or 0) > 4294967295:
        raise InputError("NodeId out of range")
    return value


def source_endpoints(source: dict[str, Any]) -> list[str]:
    """Every PLC of a project, the primary one first."""
    return [source["endpoint"], *(source.get("endpoints") or [])]


def plc_label(source: dict[str, Any], address: str) -> str:
    """What people call this PLC: the name an engineer gave it, or its address."""
    return (source.get("names") or {}).get(address) or address


def tag_endpoint(tag: dict[str, Any], primary: str) -> str:
    """The PLC a mapping belongs to. Omitted `endpoint` keeps the project's primary PLC."""
    held = tag.get("endpoint")
    return primary if held in (None, "") else endpoint_url(held)


def split_source(source: dict[str, Any]) -> list[dict[str, Any]]:
    """One `{endpoint, tags}` group per PLC. Tags without `endpoint` stay on the primary."""
    primary = source["endpoint"]
    extras = [item for item in source.get("endpoints") or [] if item != primary]
    order = [primary, *extras]
    grouped: dict[str, list[dict[str, Any]]] = {endpoint: [] for endpoint in order}
    for tag in source["tags"]:
        endpoint = tag_endpoint(tag, primary)
        if endpoint not in grouped:
            grouped[endpoint] = []
            order.append(endpoint)
        grouped[endpoint].append({key: value for key, value in tag.items() if key != "endpoint"})
    return [{"endpoint": endpoint, "tags": grouped[endpoint]} for endpoint in order]


def _mapping(
    tag: Any, ids: set[str], nodes: set[tuple[str, str]], primary: str, allowed: set[str]
) -> dict[str, Any]:
    tag_id = field(tag, "id")
    # Projects saved before HMI writes existed may omit the flag; they stay read-only.
    writable = field(tag, "writable")
    writable = False if writable is None else writable
    if (
        not isinstance(tag_id, str)
        or not _TAG_ID.fullmatch(tag_id)
        or tag_id in ids
        or not isinstance(writable, bool)
        or field(tag, "type") not in ("boolean", "number")
    ):
        raise InputError("Invalid OPC UA tag")
    node = node_id(tag.get("node"))
    endpoint = tag_endpoint(tag, primary)
    if endpoint not in allowed:
        raise InputError("Tag endpoint is not listed on this source")
    if (endpoint, node) in nodes:
        raise InputError("This node is already mapped")
    label, unit, low, high = tag.get("label"), tag.get("unit"), tag.get("min"), tag.get("max")
    if (
        not isinstance(label, str)
        or not label.strip()
        or text_length(label) > 48
        or not isinstance(unit, str)
        or text_length(unit) > 16
        or has_control(label + unit)
    ):
        raise InputError("Invalid tag label or unit")
    if not is_finite(low) or not is_finite(high) or low >= high or not is_finite(high - low):
        raise InputError("Enter a valid display range: minimum below maximum")
    # Mappings saved before display decimals existed omit them and keep automatic precision.
    decimals = {}
    if "decimals" in tag:
        if (
            tag["type"] != "number"
            or not is_integer(tag["decimals"])
            or not 0 <= tag["decimals"] <= MAX_DECIMALS
        ):
            raise InputError(
                f"Decimals must be a whole number from 0 to {MAX_DECIMALS} on a numeric tag"
            )
        decimals = {"decimals": int(tag["decimals"])}
    # An absolute deadband asks the server to report a numeric value only once it moves by more than this.
    deadband = {}
    if "deadband" in tag:
        value = tag["deadband"]
        if tag["type"] != "number" or not is_finite(value) or value < 0 or value > high - low:
            raise InputError("Deadband must be from 0 to the display range on a numeric tag")
        deadband = {"deadband": value}
    write_roles = {}
    if "writeRoles" in tag:
        roles = tag["writeRoles"]
        if (
            not writable
            or not isinstance(roles, list)
            or not roles
            or any(role not in WRITE_ROLES for role in roles)
            or len(set(roles)) != len(roles)
        ):
            raise InputError(
                "Write roles must be a non-empty list of operator, engineer or admin on a writable tag"
            )
        write_roles = {"writeRoles": list(roles)}
    ids.add(tag_id)
    nodes.add((endpoint, node))
    mapped = {
        "id": tag_id,
        "label": label.strip(),
        "type": tag["type"],
        "unit": unit.strip(),
        "min": low,
        "max": high,
        "node": node,
        "writable": writable,
        **decimals,
        **deadband,
        **write_roles,
    }
    if endpoint != primary:
        mapped["endpoint"] = endpoint
    return mapped


def _names(raw: Any, addresses: set[str]) -> dict[str, str]:
    """The names of the project's PLCs by address. A PLC without one is shown by its address."""
    if raw is None:
        return {}
    if not isinstance(raw, dict):
        raise InputError("Invalid PLC names")
    names: dict[str, str] = {}
    for address, name in raw.items():
        if address not in addresses:
            raise InputError("A PLC name belongs to an address this project does not use")
        if not isinstance(name, str) or text_length(name) > PLC_NAME_LIMIT or has_control(name):
            raise InputError(f"Use a PLC name of up to {PLC_NAME_LIMIT} characters")
        if name.strip():
            names[address] = name.strip()
    if len({name.lower() for name in names.values()}) != len(names):
        raise InputError("Two PLCs have the same name")
    return names


def parse_source(source: Any) -> dict[str, Any]:
    endpoint = endpoint_url(field(source, "endpoint"))
    extra: list[str] = []
    if "endpoints" in source and source["endpoints"] is not None:
        raw = source["endpoints"]
        if not isinstance(raw, list) or len(raw) > EXTRA_ENDPOINTS:
            raise InputError(f"Use up to {EXTRA_ENDPOINTS} extra OPC UA endpoints")
        extra = [endpoint_url(item) for item in raw]
        if endpoint in extra or len(set(extra)) != len(extra):
            raise InputError("Extra endpoints must be unique and differ from the primary")
    tags = source.get("tags")
    if not isinstance(tags, list) or len(tags) > TAG_LIMIT:
        raise InputError(f"Use up to {TAG_LIMIT} OPC UA tags")
    ids: set[str] = set()
    nodes: set[tuple[str, str]] = set()
    allowed = {endpoint, *extra}
    parsed = {
        "endpoint": endpoint,
        "tags": [_mapping(tag, ids, nodes, endpoint, allowed) for tag in tags],
    }
    if extra:
        parsed["endpoints"] = extra
    if names := _names(source.get("names"), allowed):
        parsed["names"] = names
    return parsed
