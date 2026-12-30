"""Every simulated PLC in the list works, and the package stays separate from the HMI."""

import re
from pathlib import Path

import pytest

from simulators.catalog import PLCS, speaking
from simulators.modbus.device import ModbusSimulator
from simulators.opcua.plant import Plant
from station.opc.mapping import DEMO_ENDPOINTS

BACKEND = Path(__file__).parents[2]
# The only places where the HMI may know that simulated PLCs exist.
DOORS = {"client/launcher.py", "client/simulated.py", "runtime/app.py"}


def importers(package: str, imported: str) -> set[str]:
    line = re.compile(rf"^\s*(from|import) {imported}\b", re.MULTILINE)
    folder = BACKEND / package
    return {
        file.relative_to(folder).as_posix()
        for file in folder.rglob("*.py")
        if line.search(file.read_text(encoding="utf-8"))
    }


def test_the_simulators_stay_beside_the_hmi():
    assert importers("simulators", "station") == set()
    assert importers("station", "simulators") == DOORS


def test_names_and_ports_are_used_once():
    assert len({plc.name for plc in PLCS}) == len(PLCS)
    assert len({plc.port for plc in PLCS}) == len(PLCS)


@pytest.mark.parametrize("plc", speaking("opcua").values(), ids=lambda plc: plc.name)
def test_an_opc_ua_plc_runs_within_its_ranges(plc):
    plant = plc.load()(seed=1)
    assert isinstance(plant, Plant)
    assert set(plant.WRITABLE) <= set(plant.NODES)
    plant.run(120)
    for name, (_, _, span) in plant.NODES.items():
        assert span is None or span[0] <= plant.values[name] <= span[1], name
    assert plc.address() in DEMO_ENDPOINTS, "add it in station/opc/mapping.py"


@pytest.mark.parametrize("plc", speaking("modbus").values(), ids=lambda plc: plc.name)
def test_a_modbus_device_runs(plc):
    device = plc.load()(plc.port, "127.0.0.1")
    assert isinstance(device, ModbusSimulator)
    for _ in range(240):
        device.step(0.5)
    device._reply(b"\x04\x00\x00\x00\x64")  # Every input register still fits its 16 bits.
