"""A write outside a node's range is refused with BadOutOfRange, as a real PLC does."""

from typing import Any

from asyncua import Server, ua

from simulators.opcua.plant import Plant


def refuse_out_of_range(server: Server, plant: Plant) -> None:
    # asyncua has no per-node write hook that can answer with a status code, so client writes are
    # screened at the attribute service. The simulation writes straight to the address space.
    service = server.iserver.attribute_service
    write = service.write

    def refused(item: ua.WriteValue) -> bool:
        name = item.NodeId.Identifier
        return (
            item.AttributeId == ua.AttributeIds.Value
            and item.NodeId.NamespaceIndex == 1
            and name in plant.NODES
            and item.Value.Value is not None
            and plant.refuses(name, item.Value.Value.Value)
        )

    async def checked(params: ua.WriteParameters, *args: Any, **kwargs: Any) -> list[ua.StatusCode]:
        verdicts = [refused(item) for item in params.NodesToWrite]
        passed = [item for item, out in zip(params.NodesToWrite, verdicts, strict=True) if not out]
        results = iter(
            await write(ua.WriteParameters(NodesToWrite=passed), *args, **kwargs) if passed else []
        )
        return [
            ua.StatusCode(ua.StatusCodes.BadOutOfRange) if out else next(results)
            for out in verdicts
        ]

    service.write = checked  # type: ignore[method-assign]
