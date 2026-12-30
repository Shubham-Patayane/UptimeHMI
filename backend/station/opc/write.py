"""Write one writable OPC UA mapping over the live session."""

import asyncio
from typing import Any

from asyncua import ua

from station.core import wire
from station.core.wire import InputError
from station.opc.pushed import store
from station.opc.values import _mark, _read_request, _scalar, to_variant


class WriteFailed(InputError):
    """The PLC refused the write or did not answer. The message is the reason."""


async def write_mapping(link: Any, tag_id: str, value: Any) -> Any:
    """Write one writable mapping and return the PLC's read-back value.

    None means the read-back is unavailable; the next poll then shows the actual value.
    Raises InputError when the write is refused before sending, WriteFailed when the PLC
    rejects it, the session drops or no reply arrives within `write_timeout` seconds.
    """
    for child in link._others:
        if tag_id in child._own_tags:
            return await write_mapping(child, tag_id, value)
    source, client = link._source, link._client
    tag = next((item for item in source["tags"] if item["id"] == tag_id), None) if source else None
    if tag is None or not tag["writable"]:
        raise InputError("This OPC UA tag is read-only")
    if client is None or link.own_status["state"] != "online":
        raise InputError("OPC UA is not connected. Writes are never queued.")
    node = ua.NodeId.from_string(tag["node"])
    try:
        async with asyncio.timeout(link.write_timeout):
            kind = link._types.get(tag["node"])
            if kind is None:
                kind = await client.get_node(node).read_data_type_as_variant_type()
                if client is link._client:
                    link._types[tag["node"]] = kind
            variant = to_variant(kind, value)
            [status] = await client.uaclient.write_attributes([node], [ua.DataValue(variant)])
    except InputError:
        raise
    except TimeoutError:
        raise WriteFailed(
            f"No reply within {link.write_timeout:g} s. Check the PLC value before retrying."
        ) from None
    except ua.UaStatusCodeError as error:
        raise WriteFailed(ua.StatusCode(error.code).name) from None
    except Exception:
        raise WriteFailed("Session error") from None
    if not status.is_good():
        raise WriteFailed(status.name)
    return await _read_back(link, source, client, tag)


async def read_mapping(link: Any, tag_id: str) -> Any:
    """Ask the PLC for one mapping now, past the subscription. None when it gives no valid value."""
    for child in link._others:
        if tag_id in child._own_tags:
            return await read_mapping(child, tag_id)
    source, client = link._source, link._client
    tag = next((item for item in source["tags"] if item["id"] == tag_id), None) if source else None
    if tag is None or client is None:
        return None
    return await _read_back(link, source, client, tag)


async def _read_back(link: Any, source: Any, client: Any, tag: dict[str, Any]) -> Any:
    tag_id = tag["id"]
    try:
        async with asyncio.timeout(link.write_timeout):
            [data] = await client.uaclient.read(_read_request([tag["node"]]))
    except Exception:
        return None
    actual = _scalar(data)
    if actual is None or wire.type_of(actual) != tag["type"]:
        return None
    if source is link._source and client is link._client:
        link._readings = {**link._readings, tag_id: actual}
        link._quality = {**link._quality, tag_id: _mark(data, tag, actual)}
        if link._watch is not None:
            store(link, tag_id, data)
    return actual
