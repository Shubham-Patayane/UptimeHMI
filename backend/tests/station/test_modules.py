"""Package modules load from their real paths."""

from simulators.catalog import speaking
from simulators.opcua.farm import Farm, mapping
from station.alarms.rules import TANK_ALARMS, parse_alarms
from station.historian.store import open_historian
from station.opc.link import OpcLink
from station.opc.mapping import empty_source
from station.opc.modbus import parse_modbus
from station.storage.journal import Journal
from station.widgets.cards import card_kinds
from station.widgets.manifest import parse_manifest
from station.widgets.screens import parse_layout


def test_package_modules_export_the_station_surface():
    assert TANK_ALARMS
    assert callable(parse_alarms)
    assert callable(open_historian)
    assert speaking("opcua")["heating"].port == 4848
    assert callable(Farm) and callable(mapping)
    assert callable(OpcLink)
    assert empty_source()["tags"] == []
    assert callable(parse_modbus)
    assert callable(Journal)
    assert "badge" in card_kinds()
    assert callable(parse_manifest)
    assert callable(parse_layout)
