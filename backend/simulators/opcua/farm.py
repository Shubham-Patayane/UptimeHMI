"""Several loopback OPC UA PLCs in one process, for multi-endpoint projects and load checks.

Each unit is a small anonymous server with a handful of changing tags. This is not a plant model;
the heating demo stays on port 4848.
"""

from __future__ import annotations

import asyncio
import math
import socket
from datetime import UTC, datetime
from typing import Any

from asyncua import Server, ua

from simulators.opcua.values import show, shut_down

TICK = 0.1
DEFAULT_BASE_PORT = 4850
DEFAULT_COUNT = 4
TAGS_PER_UNIT = 8


class FarmUnit:
    def __init__(self, index: int, port: int, tags: int = TAGS_PER_UNIT) -> None:
        self.index = index
        self.port = port
        self.tags = tags
        self.server = Server()
        self._ids: dict[str, ua.NodeId] = {}
        self._task: asyncio.Task[None] | None = None
        self.clock = 0.0

    @property
    def endpoint(self) -> str:
        return f"opc.tcp://127.0.0.1:{self.port}/uptimehmi"

    def value(self, slot: int) -> float:
        return round(20 + 10 * math.sin(self.clock / 3 + self.index + slot / 4), 3)

    async def start(self) -> FarmUnit:
        await self.server.init()
        self.server.set_endpoint(self.endpoint)
        self.server.set_server_name(f"UptimeHMI farm {self.index}")
        await self.server.set_application_uri(f"urn:uptimehmi:farm:{self.index}")
        self.server.set_identity_tokens([ua.AnonymousIdentityToken])
        self.server.set_security_policy([ua.SecurityPolicyType.NoSecurity])
        folder = await self.server.nodes.objects.add_folder_with_id(
            ua.NodeId("UptimeHmi", 1), ua.QualifiedName("UptimeHmi")
        )
        for slot in range(self.tags):
            name = f"Tag{slot}"
            variant = ua.Variant(self.value(slot), ua.VariantType.Double)
            node = await folder.add_variable_with_id(
                ua.NodeId(name, 1), ua.QualifiedName(name), variant
            )
            self._ids[name] = node.nodeid
        await self.server.start()
        self._task = asyncio.create_task(self._run())
        return self

    async def _run(self) -> None:
        while True:
            await asyncio.sleep(TICK)
            self.clock += TICK
            stamp = datetime.now(UTC)
            for slot in range(self.tags):
                name = f"Tag{slot}"
                kind = ua.VariantType.Double
                await show(self.server, self._ids[name], self.value(slot), kind, stamp)

    async def stop(self) -> None:
        await shut_down(self.server, self._task)


def _free_port() -> int:
    with socket.socket() as probe:
        probe.bind(("127.0.0.1", 0))
        return int(probe.getsockname()[1])


class Farm:
    def __init__(
        self,
        count: int = DEFAULT_COUNT,
        base_port: int | None = DEFAULT_BASE_PORT,
        tags: int = TAGS_PER_UNIT,
    ) -> None:
        if count < 1 or count > 50:
            raise ValueError("Farm count must be from 1 to 50")
        if base_port is None:
            ports = [_free_port() for _ in range(count)]
        else:
            ports = [base_port + index for index in range(count)]
        self.units = [FarmUnit(index, ports[index], tags) for index in range(count)]

    @property
    def endpoints(self) -> list[str]:
        return [unit.endpoint for unit in self.units]

    async def start(self) -> Farm:
        for unit in self.units:
            await unit.start()
        return self

    async def stop(self) -> None:
        for unit in self.units:
            await unit.stop()


def mapping(unit: int, slot: int, endpoint: str) -> dict[str, Any]:
    return {
        "id": f"ua_f{unit}_{slot}",
        "label": f"Farm {unit} tag {slot}",
        "type": "number",
        "unit": "",
        "min": 0,
        "max": 100,
        "node": f"ns=1;s=Tag{slot}",
        "writable": False,
        "endpoint": endpoint,
    }
