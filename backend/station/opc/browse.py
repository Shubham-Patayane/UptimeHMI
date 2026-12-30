"""Browse one node on a live OPC UA session."""

from typing import Any

from asyncua import ua

from station.core import wire
from station.core.wire import InputError
from station.opc.mapping import node_id
from station.opc.values import _read_request, _scalar


def children_of(node: ua.NodeId) -> ua.BrowseDescription:
    """Ask for the folders and variables directly below one node."""
    description = ua.BrowseDescription()
    description.NodeId = node
    description.BrowseDirection = ua.BrowseDirection.Forward
    description.ReferenceTypeId = ua.NodeId(ua.ObjectIds.HierarchicalReferences)
    description.IncludeSubtypes = True
    description.NodeClassMask = ua.NodeClass.Object | ua.NodeClass.Variable
    description.ResultMask = 63
    return description


async def browse_node(link: Any, node: Any) -> dict[str, Any]:
    node_id(node)
    client = link._client
    if client is None or link.own_status["state"] != "online" or link._browsing:
        raise InputError("Connect first or wait for browsing to finish")
    link._browsing = True
    try:
        params = ua.BrowseParameters()
        params.RequestedMaxReferencesPerNode = 100
        params.NodesToBrowse = [children_of(ua.NodeId.from_string(node))]
        [result] = await client.uaclient.browse(params)
        if not result.StatusCode.is_good():
            raise RuntimeError("Browse failed")
        references = result.References or []
        if result.ContinuationPoint:
            release = ua.BrowseNextParameters()
            release.ReleaseContinuationPoints = True
            release.ContinuationPoints = [result.ContinuationPoint]
            await client.uaclient.browse_next(release)
        items = [
            {
                "label": (ref.DisplayName.Text or ref.BrowseName.Name or "Unnamed")[:80],
                "node": ref.NodeId.to_string(),
                "folder": ref.NodeClass == ua.NodeClass.Object,
            }
            for ref in references[:100]
        ]
        variables = [item for item in items if not item["folder"]]
        data = (
            await client.uaclient.read(_read_request([item["node"] for item in variables]))
            if variables
            else []
        )
        types = {item["node"]: _scalar(value) for item, value in zip(variables, data, strict=False)}
        if client is not link._client or not link._source:
            raise RuntimeError("Session changed")
        for item in items:
            value = types.get(item["node"])
            if value is not None:
                item["type"] = wire.type_of(value)
        return {
            "items": items,
            "truncated": bool(result.ContinuationPoint) or len(references) > 100,
        }
    except Exception:
        raise InputError(
            "Could not browse this node. Check the session or enter the NodeId manually."
        ) from None
    finally:
        link._browsing = False
