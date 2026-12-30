"""A Modbus connection: reading, writing, losing it and trying it out."""

import asyncio

import pytest

from simulators.modbus.device import ModbusSimulator
from station.core.project import DEMO_PROJECT, parse_project
from station.core.wire import InputError
from station.opc.modbus import parse_modbus
from station.opc.modbus_link import ModbusLink, probe
from station.runtime.station import Station
from tests.station.conftest import equal, wait_for
from tests.station.modbus_setup import ENGINEER, LEVEL, PUMP, number

OPERATOR = {"name": "Pat", "role": "operator", "local": False}


def test_projects_without_modbus_stay_unchanged_and_modbus_tags_are_checked():
    parsed = parse_project(DEMO_PROJECT)
    assert "modbus" not in parsed
    assert parse_project(parsed) == parsed
    source = parse_modbus({"host": "127.0.0.1", "port": 5020, "unit": 1, "tags": [LEVEL, PUMP]})
    assert source["tags"][0]["node"] == "holding:0"
    with pytest.raises(InputError, match="Invalid Modbus tag"):
        parse_modbus({"host": "127.0.0.1", "port": 5020, "tags": [{**LEVEL, "id": "ua_level"}]})
    with pytest.raises(InputError, match="Boolean Modbus"):
        parse_modbus({"host": "127.0.0.1", "port": 5020, "tags": [{**LEVEL, "type": "boolean"}]})
    project = parse_project(
        {**DEMO_PROJECT, "modbus": {"host": "127.0.0.1", "port": 5020, "tags": [LEVEL]}}
    )
    assert project["modbus"]["tags"][0]["id"] == "mb_level"


def test_simulator_reads_writes_and_station_uses_pushed_modbus_values(tmp_path, loop):
    sim = loop.run(ModbusSimulator().start())
    sim.holdings[0] = 42
    station = Station(str(tmp_path / "station.sqlite"))
    try:
        project = parse_project(
            {
                **station.project,
                "modbus": {"host": "127.0.0.1", "port": sim.port, "unit": 1, "tags": [LEVEL, PUMP]},
            }
        )
        station.command(
            ENGINEER, {"kind": "save", "project": project, "revision": station.config["revision"]}
        )

        async def ticking():
            while True:
                station.tick()
                await asyncio.sleep(0.05)

        ticker = loop.call(lambda: asyncio.get_running_loop().create_task(ticking()))
        try:
            wait_for(lambda: equal(station.values.get("mb_level"), 42), timeout=8)
            assert station.quality["mb_level"]["good"] is True
            wait_for(lambda: equal(station.values.get("mb_pump"), False))
            loop.run(
                station.command(
                    OPERATOR, {"kind": "write", "id": "mb_pump", "value": True, "expected": False}
                )
            )
            wait_for(lambda: equal(sim.coils[1], True))
            wait_for(lambda: equal(station.values.get("mb_pump"), True))
        finally:
            loop.call(ticker.cancel)
            loop.run(station.modbus.shut_down())
    finally:
        station.journal.close()
        loop.run(sim.stop())


class HeldCoil(ModbusSimulator):
    """Accepts coil writes but leaves the coil unchanged, so the poll differs from the request."""

    def _reply(self, pdu: bytes) -> bytes:
        if pdu[0] == 5:
            return pdu
        return super()._reply(pdu)


def test_modbus_write_audit_uses_the_polled_read_back(tmp_path, loop):
    sim = loop.run(HeldCoil().start())
    station = Station(str(tmp_path / "station.sqlite"))
    try:
        project = parse_project(
            {
                **station.project,
                "modbus": {"host": "127.0.0.1", "port": sim.port, "unit": 1, "tags": [LEVEL, PUMP]},
            }
        )
        station.command(
            ENGINEER, {"kind": "save", "project": project, "revision": station.config["revision"]}
        )

        async def ticking():
            while True:
                station.tick()
                await asyncio.sleep(0.05)

        ticker = loop.call(lambda: asyncio.get_running_loop().create_task(ticking()))
        try:
            wait_for(lambda: equal(station.values.get("mb_pump"), False), timeout=8)
            loop.run(
                station.command(
                    OPERATOR, {"kind": "write", "id": "mb_pump", "value": True, "expected": False}
                )
            )
            written = [
                entry for entry in station.journal.entries() if entry["action"] == "PLC write"
            ]
            assert written[0]["detail"].endswith("PLC reads false")
        finally:
            loop.call(ticker.cancel)
            loop.run(station.modbus.shut_down())
    finally:
        station.journal.close()
        loop.run(sim.stop())


def test_modbus_link_reports_retrying_when_the_device_is_down(loop):
    link = ModbusLink()
    source = parse_modbus({"host": "127.0.0.1", "port": 1, "unit": 1, "tags": [LEVEL]})

    async def work():
        link.update(source)
        for _ in range(40):
            link.tick()
            await asyncio.sleep(0.05)
            if link.status["state"] == "retrying":
                return
        raise AssertionError(link.status)

    try:
        loop.run(work())
        assert link.values == {}
    finally:
        loop.run(link.shut_down())


def source_for(sim, *tags, **more):
    return parse_modbus({"host": "127.0.0.1", "port": sim.port, "tags": list(tags), **more})


def test_all_tables_over_one_connection_and_one_bad_address_hides_nothing_else(loop):
    sim = loop.run(ModbusSimulator().start())
    sim.inputs[98:100] = 7, 8
    sim.discretes[9] = True
    sim.holdings[3] = 0b100
    source = source_for(
        sim,
        number("mb_98", "input", 98),
        number("mb_99", "input", 99),
        number("mb_100", "input", 100),
        {**PUMP, "id": "mb_d", "table": "discrete", "address": 9, "writable": False},
        {**PUMP, "id": "mb_bit", "table": "holding", "address": 3, "bit": 2, "writable": False},
    )
    link = ModbusLink()
    link.poll_ms = 50
    try:
        loop.call(lambda: link.update(source))

        async def polls(count):
            for _ in range(count):
                await asyncio.sleep(0.06)
                link.tick()

        loop.run(polls(10))
        assert link.status["state"] == "online"
        assert link.values == {"mb_98": 7, "mb_99": 8, "mb_d": True, "mb_bit": True}
        assert link.status["faults"] == {"mb_100": "The device has no such address"}
        assert link.quality["mb_100"]["good"] is False
        assert sim.connections == 1 and sim.requests > 10

        async def twenty_requests_at_once():
            await asyncio.gather(
                link.link_for("mb_98")._connection.read(1, "input", 98, 2), polls(3)
            )
            return await asyncio.gather(
                *(link.link_for("mb_98")._connection.read(1, "input", 98, 2) for _ in range(20))
            )

        assert loop.run(twenty_requests_at_once()) == [[7, 8]] * 20
    finally:
        loop.run(link.shut_down())
        loop.run(sim.stop())


def test_the_connection_comes_back_after_the_device_was_off(loop, monkeypatch):
    monkeypatch.setattr("station.opc.modbus_device.RETRY_SECONDS", 0.1)
    sim = loop.run(ModbusSimulator().start())
    sim.holdings[0] = 5
    link = ModbusLink()
    link.poll_ms = 50

    async def until(state):
        for _ in range(100):
            link.tick()
            await asyncio.sleep(0.05)
            if link.status["state"] == state:
                return
        raise AssertionError(link.status)

    try:
        loop.call(lambda: link.update(source_for(sim, LEVEL)))
        loop.run(until("online"))
        loop.run(sim.stop())
        loop.run(until("retrying"))
        assert link.values == {}
        again = loop.run(ModbusSimulator(sim.port).start())
        try:
            again.holdings[0] = 6
            loop.run(until("online"))
            assert link.values == {"mb_level": 6}
        finally:
            loop.run(link.shut_down())
            loop.run(again.stop())
    finally:
        loop.run(link.shut_down())


def test_a_connection_can_be_tried_before_it_is_saved(loop):
    sim = loop.run(ModbusSimulator().start())
    sim.holdings[0] = 42
    address = {"host": "127.0.0.1", "port": sim.port, "tags": []}
    try:
        assert loop.run(probe(address)) == {"values": {}, "faults": {}}
        assert loop.run(probe({**address, "tags": [LEVEL]}))["values"] == {"mb_level": 42}
    finally:
        loop.run(sim.stop())
    with pytest.raises(InputError, match=r"refused the connection|No answer"):
        loop.run(probe(address))


def test_something_that_is_not_modbus_is_named_as_such(loop):
    async def talk():
        async def hello(reader, writer):
            await reader.read(1)
            writer.write(b"HTTP/1.1 400 Bad Request\r\n\r\n")
            await writer.drain()

        server = await asyncio.start_server(hello, "127.0.0.1", 0)
        port = server.sockets[0].getsockname()[1]
        try:
            await probe({"host": "127.0.0.1", "port": port, "tags": []})
        finally:
            server.close()

    with pytest.raises(InputError, match="does not answer with Modbus TCP"):
        loop.run(talk())
