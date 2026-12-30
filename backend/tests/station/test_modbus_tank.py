"""The simulated tank behind Modbus."""

import asyncio

import pytest

from simulators.plcs.tank import Tank, demo_tags
from station.core.wire import InputError
from station.runtime.station import Station
from tests.station.conftest import equal, wait_for
from tests.station.modbus_setup import ENGINEER


def test_sequences_and_presets_drive_the_simulated_tank(tmp_path, loop):
    tank = loop.run(Tank(0).start())
    station = Station(str(tmp_path / "station.sqlite"))
    modbus = {"host": "127.0.0.1", "port": tank.port, "tags": demo_tags()}
    program = {
        "name": "Drain",
        "steps": [
            {"kind": "write", "tag": "mb_demo_drain", "value": True},
            {
                "kind": "until",
                "tag": "mb_demo_drain",
                "op": "==",
                "value": True,
                "timeout": 5,
            },
            {"kind": "write", "tag": "mb_demo_setpoint", "value": 55.5},
        ],
    }
    preset = {"name": "Warm", "values": {"mb_demo_setpoint": 60, "mb_demo_speed": 30}}

    def command(body):
        return station.command(ENGINEER, {"revision": station.config["revision"], **body})

    async def ticking():
        while True:
            station.tick()
            await asyncio.sleep(0.05)

    ticker = loop.call(lambda: asyncio.get_running_loop().create_task(ticking()))
    try:
        project = {**station.project, "program": program, "recipes": [preset], "modbus": modbus}
        loop.call(lambda: command({"kind": "save", "project": project}))
        wait_for(lambda: equal(station.values.get("mb_demo_temperature"), 21), timeout=8)
        assert station.values["mb_demo_level"] == 40
        loop.call(lambda: command({"kind": "start"}))
        wait_for(lambda: equal(station.runner.state["status"], "completed"), timeout=8)
        assert tank.coils[1] and tank.holdings[0] == 555

        async def load():
            await command({"kind": "apply", "index": 0})

        loop.run(load())
        assert tank.holdings[:2] == [600, 30]

        loop.call(lambda: command({"kind": "start"}))
        loop.run(tank.stop())
        wait_for(lambda: equal(station.runner.state["status"], "failed"), timeout=10)
        with pytest.raises(InputError, match="Modbus device is not connected"):
            loop.call(lambda: command({"kind": "start"}))
    finally:
        loop.call(ticker.cancel)
        loop.run(station.modbus.shut_down())
        station.journal.close()


def test_the_simulated_tank_fills_heats_and_drains():
    tank = Tank(0)
    for _ in range(60):
        tank.step(0.5)
    assert tank.level > 40 and tank.temperature > 25 and tank.pumped > 0
    tank.coils[0], tank.coils[1] = False, True
    for _ in range(200):
        tank.step(0.5)
    assert tank.level == 0 and tank.discretes[0]
