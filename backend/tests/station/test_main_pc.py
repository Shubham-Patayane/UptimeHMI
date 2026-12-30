"""The client PC of a project carries on without the server: screens, alarms, scripts, writes and
history, and the server learns afterwards what it missed. Everything runs in its own process, see
`test_outages.py`."""

import contextlib
import json
import sqlite3
import time
from typing import Any, ClassVar

import httpx
import pytest

from tests.station.plant_pcs import CYCLE, PROJECT, Plant, happens, until

ALARM = {
    "id": "tank-seen",
    "label": "Tank is warm",
    "tag": "ua_tank",
    "enabled": True,
    "severity": "warning",
    "kind": "high",
    "threshold": 0,
    "hysteresis": 0,
}
CALCULATED = {
    "id": "calc_double",
    "label": "Double",
    "unit": "",
    "type": "number",
    "min": 0,
    "max": 1000,
    "expression": "ua_setpoint * 2",
}
SCRIPT = {
    "id": "beat",
    "name": "Beat",
    "enabled": True,
    "trigger": {"kind": "interval", "seconds": 1},
    "condition": "",
    "actions": [{"kind": "log", "message": "Beat"}],
}


class MainPc(Plant):
    PROJECT: ClassVar[dict[str, Any]] = {
        "program": CYCLE,
        "alarms": [ALARM],
        "virtualTags": [CALCULATED],
        "scripts": [SCRIPT],
    }

    def status(self):
        return self.local("GET", "/sequences/status").json()

    def move_window(self):
        """What the panel does: get a key while the server is there, use it once it is gone."""
        ticket = self.ask(f"/api/sequence-hosts/{PROJECT}/visit", {"client": self.panel["client"]})
        answer = self.local("POST", "/sequences/visit", ticket)
        assert answer.status_code == 200, answer.text
        return Here(**answer.json())

    def rows(self, query):
        file = self.server_folder / "data" / "projects" / PROJECT / "station.sqlite"
        with contextlib.closing(sqlite3.connect(file)) as db:
            return db.execute(query).fetchall()

    def beats(self, since):
        """Script runs by where they ran; the PC's entries carry its name."""
        lines = [line for line in self.activity()[since:] if line.startswith("script:Beat")]
        there = sum("host Line PC" in line for line in lines)
        return there, len(lines) - there


class Here:
    """The panel window on this PC's own screens."""

    def __init__(self, address, key=None):
        self.http = httpx.Client(base_url=address, headers={"origin": address}, trust_env=False)
        if key:
            assert self.http.post("/api/go-on", json={"key": key}).status_code == 200

    def event(self, name):
        with self.http.stream("GET", f"/projects/{PROJECT}/api/stream") as stream:
            wanted, deadline = "", time.monotonic() + 10
            for line in stream.iter_lines():
                if line.startswith("event: "):
                    wanted = line[7:]
                elif line.startswith("data: ") and wanted == name:
                    return json.loads(line[6:])
                assert time.monotonic() < deadline
        raise AssertionError(name)

    def command(self, **body):
        return self.http.post(f"/projects/{PROJECT}/api/command", json=body)


@pytest.fixture(scope="module")
def plant(tmp_path_factory):
    plant = MainPc(tmp_path_factory.mktemp("main-pc"))
    try:
        plant.set_up()
        plant.normal_day()
        until("the project runs on the client PC", lambda: plant.status()["screens"], 45)
        yield plant
    finally:
        for name in ("server.log", "client.log"):
            with contextlib.suppress(Exception):
                print((plant.root / name).read_text(encoding="utf-8")[-4000:])
        plant.close()


def test_the_pc_carries_on_and_the_server_catches_up(plant):
    here = plant.move_window()
    until("its station reads the PLC", lambda: "calc_double" in here.event("feed")["values"], 30)
    until("the server leaves the scripts to it", lambda: plant.events("feed").get("scriptsOn"))
    since = len(plant.activity())
    until("the PC runs the script", lambda: plant.beats(since)[0] >= 2)
    assert plant.beats(since)[1] == 0

    happens("the server stops")
    stopped_at = time.time() * 1000
    plant.kill_server()
    until("the PC notices", lambda: not here.http.get("/api/this-pc").json()["online"])
    feed = here.event("feed")
    assert feed["opc"]["state"] == "online" and "A sequence is running" in feed["plcLock"]
    assert here.http.get("/api/me").json()["thisPc"] is True
    until("its alarm is active", lambda: here.event("events")["alarms"])
    alarm = here.event("events")["alarms"][0]
    assert here.command(kind="ack", id=alarm["id"]).status_code == 200

    config = here.event("config")
    save = here.command(kind="save", revision=config["revision"], project=config["project"])
    assert save.status_code == 400

    stop = here.http.post(f"/api/sequence-hosts/{PROJECT}/stop", json={})
    assert stop.status_code == 200, stop.text
    until("writing is free", lambda: here.event("feed")["plcLock"] == "")
    assert plant.plc
    value = here.event("feed")["values"]["ua_setpoint"]
    written = here.command(kind="write", id="ua_setpoint", value=52, expected=value)
    assert written.status_code == 200, written.text
    until("the PLC got it", lambda: plant.plc.plant.values["TempSetpoint"] == 52)
    grant = here.http.post(f"/api/sequence-hosts/{PROJECT}/grants", json={}).json()["token"]
    started = plant.local("POST", "/sequences/start", {"grant": grant})
    assert started.status_code == 200, started.text
    time.sleep(8)

    happens("the server is back")
    back_at = time.time() * 1000
    plant.start_server()
    until("the PC is in touch", lambda: here.http.get("/api/this-pc").json()["online"], 40)

    def filled():
        rows = plant.rows(
            f"SELECT count(*) FROM samples WHERE at BETWEEN {stopped_at} AND {back_at}"
        )
        return rows[0][0] > (back_at - stopped_at) / 1000 * 0.7

    until("the server has the history", filled, 40)
    until("and what was done", lambda: any("→ 52" in line for line in plant.activity()))
    acked = "SELECT ackBy FROM alarms WHERE ruleId = 'tank-seen' AND clearedAt IS NULL"
    until("and the acknowledgement", lambda: plant.rows(acked)[0][0])


def test_the_window_needs_a_key_and_shows_only_its_project(plant):
    address = plant.status()["screens"]
    with httpx.Client(base_url=address, headers={"origin": address}) as stranger:
        assert stranger.post("/api/go-on", json={"key": "guess"}).status_code == 401
        assert stranger.get("/projects/other/api/history").status_code == 403
        assert stranger.get("/", headers={"host": "evil.example"}).status_code == 403


def test_a_pc_that_restarts_while_the_server_is_off_works_from_its_copy(plant):
    happens("the server stops, then the PC restarts")
    plant.kill_server()
    plant.kill_client()
    plant.start_client()
    until("its screens are there", lambda: plant.status()["screens"], 30)
    here = Here(plant.status()["screens"])
    assert here.http.get("/api/me").json()["projects"] == [PROJECT]
    until("it reads the PLC", lambda: "ua_tank" in here.event("feed")["values"], 30)
    assert here.event("config")["project"]["alarms"][0]["id"] == ALARM["id"]

    happens("the server is back and the project moves to it")
    plant.start_server()
    until("the project runs there", plant.server_sees_plc, 30)
    plant.ask(f"/api/sequence-hosts/{PROJECT}/assign", {"host": "server"})
    until("the PC has nothing left", lambda: not plant.status()["screens"], 40)
    stations = plant.client_folder.glob(f"sequences/*/stations/{PROJECT}")
    until("not even the copy", lambda: not list(stations))
    until("the server runs the scripts", lambda: not plant.events("feed").get("scriptsOn"))
