"""One project that reads several PLCs over OPC UA."""

import asyncio
import subprocess
import sys
from pathlib import Path

import pytest

from simulators.opcua.farm import Farm, FarmUnit, mapping
from station.core.project import DEMO_PROJECT, parse_project
from station.core.wire import InputError
from station.opc import OpcLink
from station.opc import session as session_module
from station.opc.link_status import merged_status, offline, unreachable
from station.opc.mapping import DEMO_ENDPOINTS
from tests.station.conftest import equal, wait_for

ONLINE = {"state": "online", "message": "Connected", "lastRead": 5, "faults": {}}


class Plants:
    """A link and three simulated PLCs, two of them used at first."""

    def __init__(self, loop, farm, link):
        self.loop, self.farm, self.link = loop, farm, link

    def source(self, *units):
        first, *others = [self.farm.endpoints[unit] for unit in units]
        tags = [mapping(unit, slot, self.farm.endpoints[unit]) for unit in units for slot in (0, 1)]
        return {"endpoint": first, "endpoints": others, "tags": tags}

    def ids(self, *units):
        return {f"ua_f{unit}_{slot}" for unit in units for slot in (0, 1)}

    def shows(self, *units):
        wait_for(lambda: equal(set(self.link.values), self.ids(*units)), timeout=20)


@pytest.fixture
def plants(tmp_path, loop, monkeypatch):
    farm = loop.run(Farm(3, None, 2).start())
    monkeypatch.setattr(session_module, "DEMO_ENDPOINTS", (*DEMO_ENDPOINTS, *farm.endpoints))
    link = OpcLink(farm.endpoints, tmp_path / "client")

    async def ticking():
        while True:
            link.tick()
            await asyncio.sleep(0.05)

    ticker = loop.call(lambda: asyncio.get_running_loop().create_task(ticking()))
    held = Plants(loop, farm, link)
    loop.call(lambda: link.connect(held.source(0, 1)))
    held.shows(0, 1)
    yield held
    loop.call(ticker.cancel)
    loop.run(link.shut_down())
    loop.run(farm.stop())


@pytest.mark.parametrize("lost", [0, 1])
def test_a_plc_that_drops_out_takes_only_its_own_tags(plants, lost):
    plants.loop.run(plants.farm.units[lost].stop())
    plants.shows(1 - lost)
    status = plants.link.status
    assert (status["state"], status["message"]) == ("online", "1 of 2 PLCs connected")
    assert set(status["faults"]) == plants.ids(lost)
    assert status["plcs"][plants.farm.endpoints[1 - lost]]["state"] == "online"
    assert status["plcs"][plants.farm.endpoints[lost]]["state"] == "retrying"
    marks = plants.link.quality
    assert not any(marks[tag]["good"] for tag in plants.ids(lost))
    assert all(marks[tag]["good"] for tag in plants.ids(1 - lost))
    assert unreachable(plants.source(0, 1), status, plants.ids(lost)) == (
        plants.farm.endpoints[lost]
    )
    assert unreachable(plants.source(0, 1), status, plants.ids(1 - lost)) is None


def test_a_plc_that_comes_back_is_read_again(plants):
    lost = plants.farm.units[1]
    plants.loop.run(lost.stop())
    plants.shows(0)
    plants.farm.units[1] = plants.loop.run(FarmUnit(1, lost.port, 2).start())
    plants.shows(0, 1)
    assert plants.link.status["message"] == "Connected"


def test_plcs_come_and_go_without_a_new_session_for_the_others(plants):
    link = plants.link
    first, second = link._client, link._others[0]._client
    plants.loop.call(lambda: link.update(plants.source(0, 1, 2)))
    assert plants.ids(0, 1) <= set(link.values)
    plants.shows(0, 1, 2)
    plants.loop.call(lambda: link.update(plants.source(0, 2)))
    plants.shows(0, 2)
    assert link._client is first
    wait_for(lambda: equal([left._client for left in link._leaving], [None]))
    assert second is not None
    plants.loop.call(lambda: link.update({**plants.source(0), "endpoints": []}))
    plants.shows(0)
    assert "plcs" not in link.status


def test_another_primary_or_a_plc_that_is_not_allowed_ends_the_connection(plants):
    unknown = "opc.tcp://192.0.2.1:4840"
    source = plants.source(0, 1)
    plants.loop.call(lambda: plants.link.update({**source, "endpoints": [unknown], "tags": []}))
    assert plants.link.status["state"] == "off"


def test_each_plc_is_browsed_on_its_own(plants):
    plants.loop.run(plants.farm.units[0].stop())
    plants.shows(1)
    found = plants.loop.run(plants.link.find("ns=0;i=85", plants.farm.endpoints[1]))
    assert {item["node"] for item in found["items"]} == {"ns=1;s=Tag0", "ns=1;s=Tag1"}
    with pytest.raises(InputError, match="Connect first"):
        plants.loop.run(plants.link.browse("ns=0;i=85", plants.farm.endpoints[0]))
    with pytest.raises(InputError, match="Connect to this PLC"):
        plants.loop.run(plants.link.browse("ns=0;i=85", plants.farm.endpoints[2]))


def test_the_worst_state_shows_only_while_no_plc_answers():
    retrying = {**offline(), "state": "retrying", "message": "Refused"}
    connecting = {**offline(), "state": "connecting", "message": "Opening session…"}
    down = merged_status([("a", connecting, {"x"}), ("b", retrying, {"y"})])
    assert (down["state"], down["message"], down["faults"]) == ("retrying", "b: Refused", {})
    up = merged_status([("a", ONLINE, {"x"}), ("b", retrying, {"y"})])
    assert (up["state"], up["lastRead"], up["faults"]) == ("online", 5, {"y": "Refused"})


def test_a_project_keeps_which_plc_a_tag_belongs_to():
    urls = ["opc.tcp://10.0.0.1:4840", "opc.tcp://10.0.0.2:4840"]
    tags = [mapping(0, 0, urls[0]), mapping(1, 0, urls[1])]
    opc = {"endpoint": urls[0], "endpoints": urls[1:], "tags": tags}
    parsed = parse_project({**DEMO_PROJECT, "opc": opc})["opc"]
    assert parsed["endpoints"] == urls[1:]
    assert [tag.get("endpoint") for tag in parsed["tags"]] == [None, urls[1]]


def test_the_load_check_for_several_plcs_runs():
    tool = Path(__file__).resolve().parents[3] / "tools" / "load_farm.py"
    done = subprocess.run(
        [sys.executable, str(tool), "--count", "2", "--tags", "2", "--seconds", "1"],
        capture_output=True,
        text=True,
        timeout=60,
        check=False,
    )
    assert done.returncode == 0, done.stderr
    assert "online_tags=4" in done.stdout
