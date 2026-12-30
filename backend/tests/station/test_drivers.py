from station.opc import OpcLink
from station.opc.drivers import OpcDriver
from station.opc.modbus_link import ModbusLink
from station.runtime.station import Station


def test_opc_and_modbus_share_the_station_driver_shape():
    link = OpcLink()
    driver = OpcDriver(link)
    assert driver.status["state"] == "off"
    assert driver.values == {}
    assert driver.quality == {}
    driver.tick()
    driver.stop()
    modbus = ModbusLink()
    assert modbus.status["state"] == "off"


def test_station_talks_to_opc_through_the_driver():
    station = Station(":memory:")
    try:
        assert station.opc_driver.link is station.opc
        assert station.opc_driver.status["state"] == "off"
        assert station.values["level"] == 65
    finally:
        station.journal.close()
