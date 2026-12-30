"""Several Modbus devices in one project."""

import asyncio

import pytest

from simulators.modbus.device import ModbusSimulator
from station.core.wire import InputError
from station.opc.modbus import parse_modbus
from station.opc.modbus_link import ModbusLink
from tests.station.modbus_setup import LEVEL


def device(key, port, **more):
    return {"id": key, "name": f"Meter {key}", "host": "127.0.0.1", "port": port, **more}


def test_an_old_project_with_one_device_is_converted_and_devices_are_checked():
    old = parse_modbus({"host": "plc", "port": 502, "unit": 3, "tags": [LEVEL]})
    [first] = old["devices"]
    assert first["name"] == "Modbus device" and first["unit"] == 3
    assert old["tags"][0]["device"] == first["id"] and "host" not in old
    assert parse_modbus(old) == old
    with pytest.raises(InputError, match="own name"):
        parse_modbus(
            {"devices": [device("a", 502), {**device("b", 502), "name": "METER a"}], "tags": []}
        )
    with pytest.raises(InputError, match="choose the Modbus device"):
        parse_modbus({"devices": [device("a", 502)], "tags": [{**LEVEL, "device": "b"}]})
    many = [device(f"d{n}", 502) for n in range(33)]
    with pytest.raises(InputError, match="up to 32"):
        parse_modbus({"devices": many, "tags": []})


def test_a_device_that_is_off_does_not_hide_the_others(loop, monkeypatch):
    monkeypatch.setattr("station.opc.modbus_device.RETRY_SECONDS", 0.1)
    one, two = (loop.run(ModbusSimulator().start()) for _ in range(2))
    one.holdings[0], two.holdings[0] = 1, 2
    source = parse_modbus(
        {
            "devices": [device("a", one.port), device("b", two.port), device("spare", 1)],
            "tags": [
                {**LEVEL, "id": "mb_one", "device": "a"},
                {**LEVEL, "id": "mb_two", "device": "b", "writable": True},
            ],
        }
    )
    link = ModbusLink()
    link.poll_ms = 50

    async def until(check):
        for _ in range(100):
            link.tick()
            await asyncio.sleep(0.05)
            if check():
                return
        raise AssertionError((link.status, link.values))

    try:
        loop.call(lambda: link.update(source))
        loop.run(until(lambda: link.values == {"mb_one": 1, "mb_two": 2}))
        assert link.status["message"] == "Connected" and set(link.status["devices"]) == {"a", "b"}
        assert loop.run(link.write("mb_two", 7)) == 7 and one.holdings[0] == 1
        loop.run(two.stop())
        loop.run(until(lambda: link.values == {"mb_one": 1}))
        assert link.status["state"] == "online"
        assert link.status["message"] == "1 of 2 devices connected"
        assert link.quality["mb_one"]["good"] and not link.quality["mb_two"]["good"]
        assert link.missing({"mb_two"}) == "Meter b" and link.missing({"mb_one"}) is None
        kept = {**source, "tags": source["tags"][:1]}
        loop.call(lambda: link.update(parse_modbus(kept)))
        assert set(link.status["devices"]) == {"a"} and link.values == {"mb_one": 1}
    finally:
        loop.run(link.shut_down())
        loop.run(one.stop())


def test_units_behind_one_gateway_share_a_connection(loop):
    sim = loop.run(ModbusSimulator().start())
    source = parse_modbus(
        {
            "devices": [device("a", sim.port, unit=1), device("b", sim.port, unit=2)],
            "tags": [
                {**LEVEL, "id": "mb_one", "device": "a"},
                {**LEVEL, "id": "mb_two", "device": "b"},
            ],
        }
    )
    link = ModbusLink()
    link.poll_ms = 50

    async def ticks():
        for _ in range(10):
            link.tick()
            await asyncio.sleep(0.06)

    try:
        loop.call(lambda: link.update(source))
        loop.run(ticks())
        assert set(link.values) == {"mb_one", "mb_two"} and sim.connections == 1
    finally:
        loop.run(link.shut_down())
        loop.run(sim.stop())
