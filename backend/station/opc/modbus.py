"""Modbus TCP settings of a project, and how values sit in registers.

A project lists its devices and maps `mb_` tags onto the four tables of one device each: holding and
input registers (16 bits each), coils and discrete inputs (one bit each). Numbers may span two
registers and be scaled. `modbus_link.py` talks to the devices.
"""

from __future__ import annotations

import math
import re
import struct
from typing import Any

from station.core.wire import InputError, display, has_control, is_finite, is_integer

TAG_LIMIT = 256
DEVICE_LIMIT = 32
# The device of projects saved when they could have only one.
FIRST_DEVICE = "device1"
DEFAULT_PORT = 502
REGISTERS = ("holding", "input")
BITS = ("coil", "discrete")
# How a number is stored: struct code and how many registers it takes.
FORMATS = {
    "uint16": (">H", 1),
    "int16": (">h", 1),
    "uint32": (">I", 2),
    "int32": (">i", 2),
    "float32": (">f", 2),
}
WORD_ORDERS = ("high", "low")
_READ = {"coil": 1, "discrete": 2, "holding": 3, "input": 4}
# The protocol allows 125 registers or 2000 bits in one request; some devices stop earlier.
_MOST = {"coil": 1000, "discrete": 1000, "holding": 100, "input": 100}
_DEVICE_ID = re.compile(r"[a-z0-9_-]{1,40}")


# --- the project's settings -----------------------------------------------------------------------


def empty_modbus() -> dict[str, Any]:
    return {"devices": [], "tags": []}


def parse_modbus(raw: Any) -> dict[str, Any]:
    if raw is None:
        return empty_modbus()
    if not isinstance(raw, dict):
        raise InputError("Invalid Modbus source")
    listed, tags = raw.get("devices"), raw.get("tags")
    if "host" in raw and listed is None:
        # Saved when a project had one device, without a name.
        listed = [{**raw, "id": FIRST_DEVICE, "name": "Modbus device"}]
    if not isinstance(listed, list) or len(listed) > DEVICE_LIMIT:
        raise InputError(f"Use up to {DEVICE_LIMIT} Modbus devices")
    if not isinstance(tags, list) or len(tags) > TAG_LIMIT:
        raise InputError(f"Use up to {TAG_LIMIT} Modbus tags")
    devices = [_device(item) for item in listed]
    names = {device["name"].casefold() for device in devices}
    if len(names) < len(devices) or len({device["id"] for device in devices}) < len(devices):
        raise InputError("Give each Modbus device its own name")
    ids: set[str] = set()
    known = [device["id"] for device in devices]
    return {"devices": devices, "tags": [_tag(tag, ids, known) for tag in tags]}


def _device(raw: Any) -> dict[str, Any]:
    if not isinstance(raw, dict):
        raise InputError("Invalid Modbus device")
    device_id, name, host, port = (raw.get(key) for key in ("id", "name", "host", "port"))
    unit, order = raw.get("unit", 1), raw.get("wordOrder", "high")
    if not isinstance(device_id, str) or not _DEVICE_ID.fullmatch(device_id):
        raise InputError("Invalid Modbus device")
    if not isinstance(name, str) or not name.strip() or len(name) > 48 or has_control(name):
        raise InputError("Give the Modbus device a name of up to 48 characters")
    if (
        not isinstance(host, str)
        or not host
        or len(host) > 253
        or not host.isascii()
        or not all(char.isalnum() or char in ".-:_" for char in host)
    ):
        raise InputError("Enter the device address, for example 192.168.0.10")
    if not is_integer(port) or not 1 <= int(port) <= 65535:
        raise InputError("Invalid Modbus port")
    if not is_integer(unit) or not 0 <= int(unit) <= 255:
        raise InputError("Modbus unit must be 0–255")
    if order not in WORD_ORDERS:
        raise InputError("Invalid Modbus word order")
    return {
        "id": device_id,
        "name": name.strip(),
        "host": host,
        "port": int(port),
        "unit": int(unit),
        "wordOrder": order,
    }


def split_devices(source: dict[str, Any]) -> list[dict[str, Any]]:
    """Each device with its own tags, for the ones that have any."""
    split = [
        {**device, "tags": [tag for tag in source["tags"] if tag["device"] == device["id"]]}
        for device in source["devices"]
    ]
    return [device for device in split if device["tags"]]


def _tag(tag: Any, ids: set[str], devices: list[str]) -> dict[str, Any]:
    if not isinstance(tag, dict):
        raise InputError("Invalid Modbus tag")
    tag_id, label, kind = tag.get("id"), tag.get("label"), tag.get("type")
    table, address = tag.get("table"), tag.get("address")
    unit = tag.get("unit") or ""
    writable = False if tag.get("writable") is None else tag.get("writable")
    if (
        not isinstance(tag_id, str)
        or not tag_id.startswith("mb_")
        or len(tag_id) > 43
        or not all(char.isascii() and (char.isalnum() or char in "_-") for char in tag_id)
        or tag_id in ids
        or kind not in ("boolean", "number")
        or table not in _READ
        or not isinstance(writable, bool)
        or not isinstance(label, str)
        or not label.strip()
        or len(label) > 48
        or not isinstance(unit, str)
        or len(unit) > 16
    ):
        raise InputError("Invalid Modbus tag")
    name = label.strip()
    device = tag.get("device", FIRST_DEVICE)
    if device not in devices:
        raise InputError(f"{name}: choose the Modbus device it comes from")
    if not is_integer(address) or not 0 <= int(address) <= 65535:
        raise InputError(f"{name}: the address must be a whole number from 0 to 65535")
    address = int(address)
    if kind == "number" and table not in REGISTERS:
        raise InputError("Boolean Modbus tags use coils; numeric tags use holding registers")
    if writable and table not in ("holding", "coil"):
        raise InputError(f"{name}: only holding registers and coils can be written")
    low, high = tag.get("min", 0), tag.get("max", 1 if kind == "boolean" else 65535)
    if not is_finite(low) or not is_finite(high) or low >= high:
        raise InputError("Enter a valid display range: minimum below maximum")
    details = (
        _number(tag, name, address) if kind == "number" else _boolean(tag, name, table, writable)
    )
    bit = f".{details['bit']}" if "bit" in details else ""
    ids.add(tag_id)
    return {
        "id": tag_id,
        "label": name,
        "type": kind,
        "unit": unit,
        "min": low,
        "max": high,
        "device": device,
        "table": table,
        "address": address,
        **details,
        "writable": writable,
        "node": f"{table}:{address}{bit}",
    }


def _number(tag: dict[str, Any], name: str, address: int) -> dict[str, Any]:
    form, scale, offset = tag.get("format", "uint16"), tag.get("scale", 1), tag.get("offset", 0)
    if form not in FORMATS:
        raise InputError(f"{name}: unknown number format")
    if address + FORMATS[form][1] > 65536:
        raise InputError(f"{name}: a 32-bit number needs two registers")
    if not is_finite(scale) or scale == 0 or not is_finite(offset):
        raise InputError(f"{name}: the scale must be a number other than 0")
    decimals = tag.get("decimals")
    if decimals is not None and (not is_integer(decimals) or not 0 <= decimals <= 6):
        raise InputError("Decimals must be a whole number from 0 to 6 on a numeric tag")
    return {
        "format": form,
        "scale": scale,
        "offset": offset,
        **({} if decimals is None else {"decimals": int(decimals)}),
    }


def _boolean(tag: dict[str, Any], name: str, table: str, writable: bool) -> dict[str, Any]:
    if table not in REGISTERS:
        return {}
    bit = tag.get("bit")
    if bit is None:
        raise InputError("Boolean Modbus tags use coils; numeric tags use holding registers")
    if not is_integer(bit) or not 0 <= bit <= 15:
        raise InputError(f"{name}: the bit must be from 0 to 15")
    if writable:
        # Writing one bit would mean writing the 15 others back as they were a moment ago.
        raise InputError(f"{name}: a single bit of a register can only be read")
    return {"bit": int(bit)}


# --- values in registers --------------------------------------------------------------------------


def _size(tag: dict[str, Any]) -> int:
    return FORMATS[tag["format"]][1] if "format" in tag else 1


def decode(tag: dict[str, Any], registers: list[int], word_order: str) -> Any:
    """The tag's value from its registers, or None when it is not a usable number."""
    if "bit" in tag:
        return bool(registers[0] >> tag["bit"] & 1)
    words = registers if word_order == "high" else registers[::-1]
    code, _ = FORMATS[tag["format"]]
    raw = struct.unpack(code, struct.pack(f">{len(words)}H", *words))[0]
    value = raw * tag["scale"] + tag["offset"]
    if not math.isfinite(value):
        return None
    if tag["format"] == "float32":
        # 32 bits hold about seven digits; the rest is noise from widening to 64 bits.
        value = float(f"{value:.7g}")
    value = round(value, 9)
    return int(value) if float(value).is_integer() else value


def encode(tag: dict[str, Any], value: Any, word_order: str) -> list[int]:
    if isinstance(value, bool) or not is_finite(value):
        raise InputError("This Modbus tag takes a number")
    code, size = FORMATS[tag["format"]]
    raw: Any = (value - tag["offset"]) / tag["scale"]
    if tag["format"] != "float32":
        whole = round(raw)
        if abs(raw - whole) > 1e-6:
            step = display(abs(tag["scale"]))
            raise InputError(f"{tag['label']} changes in steps of {step}")
        raw = whole
    try:
        words = list(struct.unpack(f">{size}H", struct.pack(code, raw)))
    except struct.error, OverflowError:
        raise InputError(f"{tag['label']}: {display(value)} does not fit the register") from None
    return words if word_order == "high" else words[::-1]


def plan(tags: list[dict[str, Any]]) -> list[tuple[str, int, int, list[dict[str, Any]]]]:
    """Requests that cover all tags: (table, first address, count, tags). Only addresses that touch
    are joined, because a device may refuse a request that covers an address it does not have."""
    requests: list[tuple[str, int, int, list[dict[str, Any]]]] = []
    for tag in sorted(tags, key=lambda item: (item["table"], item["address"])):
        end = tag["address"] + _size(tag)
        if requests:
            table, first, count, held = requests[-1]
            joined = max(first + count, end) - first
            if table == tag["table"] and tag["address"] <= first + count and joined <= _MOST[table]:
                requests[-1] = (table, first, joined, [*held, tag])
                continue
        requests.append((tag["table"], tag["address"], end - tag["address"], [tag]))
    return requests
