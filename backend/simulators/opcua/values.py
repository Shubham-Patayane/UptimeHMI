"""What the simulated OPC UA servers have in common: showing a value and stopping cleanly."""

import asyncio
from datetime import datetime
from typing import Any

from asyncua import Server, ua


async def show(
    server: Server, node: ua.NodeId, value: Any, kind: ua.VariantType, stamp: datetime
) -> None:
    """Give one node a new value, read from the plant at `stamp`."""
    await server.write_attribute_value(
        node,
        ua.DataValue(Value=ua.Variant(value, kind), SourceTimestamp=stamp, ServerTimestamp=stamp),
    )


async def shut_down(server: Server, task: asyncio.Task[None] | None) -> None:
    if task:
        task.cancel()
        await asyncio.gather(task, return_exceptions=True)
    # Server.stop() leaves client sessions, and their subscription loops, running.
    for session in list(server.iserver._external_sessions.values()):
        await session.close_session()
    await server.stop()
