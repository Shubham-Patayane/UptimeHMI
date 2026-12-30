"""Find every usable variable below one node, so an engineer need not open each folder."""

import logging
import time
from collections.abc import Awaitable, Callable
from typing import Any

from asyncua import ua

from station.core import wire
from station.core.wire import InputError, is_finite
from station.opc.browse import children_of
from station.opc.mapping import node_id
from station.opc.values import _read_request, _scalar

log = logging.getLogger("uptime_hmi")

MAX_FOUND = 2000
_MAX_NODES = 10_000
_MAX_DEPTH = 12
# The projects server gives a station 30 seconds to answer.
_SECONDS = 20.0
_BATCH = 50
# The server's own diagnostics and the standard lists every server carries hold no plant signals.
_STANDARD = {ua.NodeId(number) for number in (2253, 23470, 31915)}


class _Found:
    """One variable on the way to the page."""

    def __init__(self, node: ua.NodeId, name: str, path: tuple[str, ...]) -> None:
        self.node = node
        self.name = name
        self.path = path
        self.range: ua.NodeId | None = None
        self.unit: ua.NodeId | None = None


async def _in_batches[Item, Result](
    call: Callable[[list[Item]], Awaitable[list[Result]]], items: list[Item]
) -> list[Result]:
    """Ask in groups, and in smaller ones when the PLC allows fewer at a time."""
    results: list[Result] = []
    size = _BATCH
    while len(results) < len(items):
        group = items[len(results) : len(results) + size]
        try:
            answers = await call(group)
        except ua.UaStatusCodeError as error:
            if error.code != ua.StatusCodes.BadTooManyOperations or size == 1:
                raise
            size = max(1, size // 4)
            continue
        if len(answers) != len(group):
            raise RuntimeError("Incomplete answer")
        results += answers
    return results


async def _children(client: Any, nodes: list[ua.NodeId]) -> list[ua.BrowseResult]:
    params = ua.BrowseParameters()
    params.RequestedMaxReferencesPerNode = 1000
    params.NodesToBrowse = [children_of(node) for node in nodes]
    results = await client.uaclient.browse(params)
    for result in results:
        result.References = list(result.References or [])
        point = result.ContinuationPoint
        while point:
            following = ua.BrowseNextParameters()
            following.ReleaseContinuationPoints = len(result.References) >= _MAX_NODES
            following.ContinuationPoints = [point]
            [more] = await client.uaclient.browse_next(following)
            result.References += more.References or []
            point = None if following.ReleaseContinuationPoints else more.ContinuationPoint
    return results


async def _values(client: Any, nodes: list[ua.NodeId]) -> list[ua.DataValue]:
    async def read(group: list[ua.NodeId]) -> list[ua.DataValue]:
        return await client.uaclient.read(_read_request([node.to_string() for node in group]))

    return await _in_batches(read, nodes)


async def _walk(client: Any, start: ua.NodeId, deadline: float) -> tuple[list[_Found], bool]:
    """Every variable below `start`, folder by folder, and whether some may be missing."""
    seen = {start}
    found: list[_Found] = []
    level: list[tuple[ua.NodeId, tuple[str, ...], _Found | None]] = [(start, (), None)]
    for _ in range(_MAX_DEPTH):
        following: list[tuple[ua.NodeId, tuple[str, ...], _Found | None]] = []
        for first in range(0, len(level), _BATCH):
            if time.monotonic() > deadline:
                return found, True
            group = level[first : first + _BATCH]
            results = await _in_batches(
                lambda nodes: _children(client, nodes), [node for node, _, _ in group]
            )
            for (parent, path, owner), result in zip(group, results, strict=True):
                if not result.StatusCode.is_good():
                    if parent == start:
                        raise RuntimeError("Browse failed")
                    continue
                for ref in result.References:
                    if ref.NodeId.ServerIndex:
                        continue
                    node = ua.NodeId(
                        ref.NodeId.Identifier, ref.NodeId.NamespaceIndex, ref.NodeId.NodeIdType
                    )
                    name = ref.DisplayName.Text or ref.BrowseName.Name or "Unnamed"
                    if ref.ReferenceTypeId == ua.NodeId(ua.ObjectIds.HasProperty):
                        if owner and ref.BrowseName.Name == "EURange":
                            owner.range = node
                        elif owner and ref.BrowseName.Name == "EngineeringUnits":
                            owner.unit = node
                        continue
                    if node in seen or node in _STANDARD:
                        continue
                    if len(seen) >= _MAX_NODES or len(found) >= MAX_FOUND:
                        return found, True
                    seen.add(node)
                    item = None
                    if ref.NodeClass == ua.NodeClass.Variable:
                        item = _Found(node, name, path)
                        found.append(item)
                    # A variable can hold more: a structure in the PLC lists its fields below it.
                    following.append((node, (*path, name), item))
        level = following
        if not level:
            return found, False
    return found, True


def _usable(node: ua.NodeId) -> bool:
    try:
        node_id(node.to_string())
    except InputError:
        return False
    return True


async def find_variables(link: Any, node: Any) -> dict[str, Any]:
    """The number and on/off variables below `node`, with their range and unit where the PLC gives them.

    `skipped` counts variables of other kinds (texts, lists, no readable value). `truncated` tells that
    the search stopped at a limit.
    """
    node_id(node)
    client = link._client
    if client is None or link.own_status["state"] != "online" or link._browsing:
        raise InputError("Connect first or wait for browsing to finish")
    link._browsing = True
    try:
        found, truncated = await _walk(
            client, ua.NodeId.from_string(node), time.monotonic() + _SECONDS
        )
        usable = [item for item in found if _usable(item.node)]
        values = [_scalar(data) for data in await _values(client, [item.node for item in usable])]
        extras = [
            extra
            for item, value in zip(usable, values, strict=True)
            if value is not None
            for extra in (item.range, item.unit)
            if extra is not None
        ]
        details = dict(zip(extras, await _values(client, extras), strict=True))
        if client is not link._client or not link._source:
            raise RuntimeError("Session changed")
        items = []
        for item, value in zip(usable, values, strict=True):
            if value is None:
                continue
            entry: dict[str, Any] = {
                "label": item.name[:80],
                "path": " / ".join(item.path)[:240],
                "node": item.node.to_string(),
                "type": wire.type_of(value),
            }
            span = _content(details.get(item.range), ua.Range)
            if span and is_finite(span.Low) and is_finite(span.High) and span.Low < span.High:
                entry |= {"min": span.Low, "max": span.High}
            unit = _content(details.get(item.unit), ua.EUInformation)
            if unit and unit.DisplayName.Text:
                entry["unit"] = unit.DisplayName.Text[:16]
            items.append(entry)
        return {"items": items, "skipped": len(found) - len(items), "truncated": truncated}
    except Exception:
        log.info("Could not search the PLC for variables", exc_info=True)
        raise InputError(
            "Could not search this folder. Check the connection, or open the folders one by one."
        ) from None
    finally:
        link._browsing = False


def _content(data: ua.DataValue | None, kind: type) -> Any:
    if data is None or not data.StatusCode.is_good() or data.Value is None:
        return None
    return data.Value.Value if isinstance(data.Value.Value, kind) else None
