"""Small station driver interface. OPC UA is the first driver; Modbus TCP is the second.

S7 and MQTT are documented slots only: a project cannot select them yet.
S7 stays a slot because the common Python client (python-snap7) is LGPL, not a permissive licence.
MQTT stays a slot because a usable driver needs project schema, mapping, writes and UI beyond a small loopback client.
"""

from __future__ import annotations

from typing import Any

from station.opc.link import OpcLink


class OpcDriver:
    """OPC UA behind the station driver interface. The live object is still an `OpcLink`."""

    name = "opcua"

    def __init__(self, link: OpcLink) -> None:
        self.link = link

    def connect(self, source: dict[str, Any]) -> None:
        self.link.connect(source)

    def update(self, source: dict[str, Any]) -> None:
        self.link.update(source)

    def stop(self) -> None:
        self.link.stop()

    def tick(self) -> None:
        self.link.tick()

    async def shut_down(self) -> None:
        await self.link.shut_down()

    async def write(self, tag_id: str, value: Any) -> Any:
        return await self.link.write(tag_id, value)

    @property
    def status(self) -> dict[str, Any]:
        return self.link.status

    @property
    def values(self) -> dict[str, Any]:
        return self.link.values

    @property
    def quality(self) -> dict[str, Any]:
        return self.link.quality
