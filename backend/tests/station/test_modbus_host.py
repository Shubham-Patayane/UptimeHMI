"""A client PC runs a sequence on a Modbus device by itself."""

import pytest

from simulators.modbus.device import ModbusSimulator
from station.opc.modbus import parse_modbus
from station.sequences.host_journal import LocalJournal
from station.sequences.hosted import Hosted
from tests.station.conftest import wait_for
from tests.station.modbus_setup import PUMP

LEVEL = {
    "id": "mb_target",
    "label": "Target",
    "type": "number",
    "unit": "%",
    "min": 0,
    "max": 100,
    "table": "holding",
    "address": 0,
    "writable": True,
}
PROGRAM = {
    "name": "Fill",
    "steps": [
        {"kind": "write", "tag": "mb_target", "value": 60},
        {"kind": "until", "tag": "mb_target", "op": ">=", "value": 60, "timeout": 20},
        {"kind": "write", "tag": "mb_pump", "value": True},
        {"kind": "wait", "seconds": 60},
    ],
}


def _until(check):
    def attempt():
        assert check()

    wait_for(attempt, timeout=15, interval=0.1)


@pytest.mark.parametrize("end", ["stop", "device off"])
def test_a_modbus_sequence_runs_on_the_client_pc(tmp_path, loop, end):
    device = loop.run(ModbusSimulator().start())
    source = parse_modbus({"host": "127.0.0.1", "port": device.port, "tags": [LEVEL, PUMP]})
    journal = LocalJournal(tmp_path / "journal.sqlite")
    cache = {"version": 1, "releasing": False, "program": PROGRAM, "modbus": source}

    def no_opc(_):
        raise AssertionError("A project without OPC UA opens no OPC UA session")

    hosted = Hosted("line", cache, journal, no_opc)
    tick = lambda: loop.call(hosted.tick)  # noqa: E731
    stopped = False

    def step(check):
        def attempt():
            tick()
            return loop.call(check)

        _until(attempt)

    try:
        step(lambda: "mb_target" in hosted.modbus.values)
        assert loop.call(lambda: hosted.problem) is None
        loop.call(lambda: hosted.start_run({"name": "ana", "role": "operator"}, "in a test"))
        step(lambda: hosted.runner.state["step"] == 4)
        assert device.holdings[0] == 60 and device.coils[1]
        if end == "stop":
            loop.call(lambda: hosted.stop_run("ana", "in a test"))
        else:
            loop.run(device.stop())
            stopped = True
        step(lambda: not hosted.runner.running)
        log = [entry["action"] for entry in journal.recent("line")]
        assert log[-1] == "Started sequence" and log.count("PLC write") == 2
    finally:
        loop.run(hosted.shut_down())
        if not stopped:
            loop.run(device.stop())
        journal.close()
