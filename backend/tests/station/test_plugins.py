from pathlib import Path
from typing import Any

import pytest

from station.opc import OpcLink
from station.opc.plugins import DatasourcePlugin, DatasourceRegistry, datasources


class _FakePlugin:
    def __init__(self, endpoints: list[str], root: str | Path) -> None:
        self.endpoints = endpoints
        self.root = Path(root)
        self.status: dict[str, Any] = {
            "state": "offline",
            "message": "",
            "lastRead": None,
            "faults": {},
        }
        self.values: dict[str, Any] = {}

    def update(self, source: dict[str, Any] | None, *, connect: bool = False) -> None:
        pass

    def tick(self) -> None:
        pass

    def stop(self) -> None:
        pass

    async def shut_down(self) -> None:
        pass

    async def browse(self, node: Any) -> dict[str, Any]:
        return {"items": [], "truncated": False}


def test_default_registry_exposes_opc_ua_plugin(tmp_path):
    listed = datasources.list_plugins()
    assert {"scheme": "opc.tcp", "title": "OPC UA"} in listed
    instance = datasources.create("opc.tcp", [], tmp_path)
    assert isinstance(instance, OpcLink)
    assert isinstance(instance, DatasourcePlugin)


def test_custom_datasource_plugin_can_be_registered_and_instantiated(tmp_path):
    reg = DatasourceRegistry()
    reg.register("modbus", "Modbus TCP", _FakePlugin)
    assert reg.list_plugins() == [{"scheme": "modbus", "title": "Modbus TCP"}]
    plugin = reg.create("MODBUS", ["modbus://127.0.0.1:502"], tmp_path)
    assert isinstance(plugin, DatasourcePlugin)
    with pytest.raises(KeyError):
        reg.create("unknown", [], tmp_path)
