"""The PLCs of each project in the list of the projects server."""

import pytest

from station.core.project import DEMO_PROJECT, parse_project
from station.opc.link_status import merged_status, offline
from station.opc.mapping import DEMO_ENDPOINT
from station.server.plc_list import plc_list
from station.server.projects import create_projects_app
from tests.station.conftest import serve, wait_for
from tests.station.modbus_setup import PUMP
from tests.station.plc_tags import SETPOINT, TANK

FAR = "opc.tcp://127.0.0.1:4849/far"
ONLINE = {"state": "online", "message": "Connected", "lastRead": 5, "faults": {}}


def project(**opc):
    return parse_project({**DEMO_PROJECT, "opc": {"endpoint": DEMO_ENDPOINT, "tags": [], **opc}})


def test_a_plc_counts_once_something_is_read_from_it():
    assert plc_list(project()) == []
    assert plc_list(project(), ONLINE)[0]["state"] == "online"
    [plc] = plc_list(project(tags=[SETPOINT, TANK]))
    assert plc == {
        "kind": "opc",
        "name": DEMO_ENDPOINT.removeprefix("opc.tcp://"),
        "address": DEMO_ENDPOINT,
        "state": "off",
        "tags": 2,
    }


def test_several_plcs_keep_their_own_name_state_and_tags():
    several = project(
        endpoints=[FAR],
        names={FAR: "Far tank"},
        tags=[SETPOINT, {**TANK, "endpoint": FAR}],
    )
    status = merged_status(
        [(DEMO_ENDPOINT, ONLINE, {"ua_setpoint"}), (FAR, {**offline(), "state": "retrying"}, set())]
    )
    near, far = plc_list(several, status)
    assert (near["state"], near["tags"]) == ("online", 1)
    assert (far["name"], far["state"], far["tags"]) == ("Far tank", "retrying", 1)


@pytest.mark.parametrize("live", [True, False])
def test_modbus_devices_are_listed_beside_the_opc_plcs(live):
    source = {
        "devices": [{"id": "skid", "name": "Skid", "host": "10.0.0.7", "port": 502}],
        "tags": [{**PUMP, "device": "skid"}],
    }
    status = {"devices": {"skid": ONLINE}} if live else None
    [device] = plc_list({**project(), "modbus": source}, None, status)
    assert device == {
        "kind": "modbus",
        "name": "Skid",
        "address": "10.0.0.7:502",
        "state": "online" if live else "off",
        "tags": 1,
    }


def test_the_projects_list_carries_the_plcs_of_running_and_stopped_projects(tmp_path):
    with serve(create_projects_app(tmp_path / "projects")) as host:
        body = {"action": "create", "id": "line", "name": "Line"}
        assert host.post("/api/projects", body).json()["plcs"] == []

        def listed():
            [line] = host.get("/api/projects").json()
            assert line["state"] == "running" and line["plcs"] == []

        wait_for(listed, 15)
        host.post("/api/projects", {"action": "stop", "id": "line"})

        def stopped():
            [line] = host.get("/api/projects").json()
            assert line["state"] == "stopped" and line["plcs"] == []

        wait_for(stopped, 15)
