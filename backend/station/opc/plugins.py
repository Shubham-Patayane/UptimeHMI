"""Datasource plugin interface and registry for UptimeHMI.

New field protocols (e.g. Modbus TCP, MQTT, BACnet) implement DatasourcePlugin
and register a factory by URI scheme via register_datasource().
"""

from __future__ import annotations

from collections.abc import Callable
from pathlib import Path
from typing import Any, Protocol, runtime_checkable

from station.opc.link import OpcLink


@runtime_checkable
class DatasourcePlugin(Protocol):
    @property
    def status(self) -> dict[str, Any]: ...

    @property
    def values(self) -> dict[str, Any]: ...

    def update(self, source: dict[str, Any] | None, *, connect: bool = False) -> None: ...
    def tick(self) -> None: ...
    def stop(self) -> None: ...
    async def shut_down(self) -> None: ...
    async def browse(self, node: Any) -> dict[str, Any]: ...


DatasourceFactory = Callable[[list[str], str | Path], DatasourcePlugin]


class DatasourceRegistry:
    def __init__(self) -> None:
        self._factories: dict[str, tuple[str, DatasourceFactory]] = {}

    def register(self, scheme: str, title: str, factory: DatasourceFactory) -> None:
        key = scheme.strip().lower()
        if not key:
            raise ValueError("Datasource scheme must not be empty")
        self._factories[key] = (title, factory)

    def create(self, scheme: str, endpoints: list[str], root: str | Path) -> DatasourcePlugin:
        key = scheme.strip().lower()
        entry = self._factories.get(key)
        if entry is None:
            raise KeyError(f"Unknown datasource scheme: {scheme}")
        _, factory = entry
        return factory(endpoints, root)

    def list_plugins(self) -> list[dict[str, str]]:
        return [
            {"scheme": scheme, "title": title}
            for scheme, (title, _) in sorted(self._factories.items())
        ]


datasources = DatasourceRegistry()
datasources.register("opc.tcp", "OPC UA", OpcLink)
