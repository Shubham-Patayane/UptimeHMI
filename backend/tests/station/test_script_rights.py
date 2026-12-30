"""Who may arm and run scripts, and the writes they may make."""

import asyncio

import pytest

from station.core import wire
from station.opc import OpcLink
from station.opc.mapping import empty_source
from station.runtime.app import create_station_app
from station.runtime.station import Station
from tests.station.automation_setup import ADMIN, SETPOINT, entries, script
from tests.station.conftest import ENGINEER, serve, wait_for


class OnlineLink(OpcLink):
    """An online session without a network: readings are set by the test and writes are recorded."""

    def __init__(self) -> None:
        super().__init__()
        self.sample: dict = {"ua_setpoint": 10}
        self.writes: list = []

    @property
    def status(self):
        return {"state": "online", "faults": {}, "lastRead": wire.now(), "message": ""}

    @property
    def values(self):
        return self.sample

    def tick(self) -> None:
        pass

    async def write(self, tag_id, value):
        self.writes.append((tag_id, value))
        self.sample[tag_id] = value
        return value


def test_script_writes_are_gated_and_every_rejection_is_audited():
    async def main():
        station = Station(":memory:", OnlineLink())
        try:
            project = {**station.project, "opc": {**empty_source(), "tags": [SETPOINT]}}
            station.command(
                ENGINEER,
                {"kind": "save", "revision": station.config["revision"], "project": project},
            )
            for tag, value, reason in [
                ("level", 5, "read-only"),
                ("speed", 500, "between"),
                ("speed", None, "no valid result"),
                ("calc_x", 1, "Virtual tags are read-only"),
                ("pump", 1, "Expected boolean"),
            ]:
                with pytest.raises(ValueError, match=reason):
                    station.script_write("Rinse", tag, value)
            assert len(entries(station, "Script write rejected")) == 5
            assert {e["actor"] for e in entries(station, "Script write rejected")} == {
                "script:Rinse"
            }
            await station.script_write("Rinse", "ua_setpoint", 42)
            assert station.opc.writes == [("ua_setpoint", 42)]
            [written] = entries(station, "PLC write")
            assert written["actor"] == "script:Rinse" and written["detail"].startswith(
                "Script Rinse · Setpoint"
            )
            # A client PC hosting the sequences locks PLC writes; read-only mappings stay read-only.
            station.sequence_host = "LINE-PC"
            with pytest.raises(ValueError, match="LINE-PC"):
                station.script_write("Rinse", "ua_setpoint", 1)
            station.sequence_host = ""
            station.opc.sample["ua_setpoint"] = 42
            station.project["opc"]["tags"][0]["writable"] = False
            with pytest.raises(ValueError, match="read-only"):
                station.script_write("Rinse", "ua_setpoint", 1)
            rejected = [
                e["detail"]
                for e in station.journal.entries()
                if e["action"] == "PLC write rejected"
            ]
            assert any(
                "LINE-PC" in detail for detail in entries_detail(station, "Script write rejected")
            )
            assert rejected and rejected[0].startswith("Script Rinse")
            station.project["opc"]["tags"][0]["writable"] = True
            station.runner.state["status"] = "running"
            with pytest.raises(ValueError, match="Stop the sequence"):
                station.script_write("Rinse", "speed", 50)
            assert station.opc.writes == [("ua_setpoint", 42)]
        finally:
            station.journal.close()

    asyncio.run(main())


def entries_detail(station, action):
    return [entry["detail"] for entry in entries(station, action)]


def test_only_admins_arm_or_run_scripts():
    station = Station(":memory:")
    try:
        log = [{"kind": "log", "message": "x"}]
        revision = station.config["revision"]
        with pytest.raises(ValueError, match="Admin access"):
            station.command(
                ENGINEER,
                {
                    "kind": "save",
                    "revision": revision,
                    "project": {**station.project, "scripts": [script(log)]},
                },
            )
        disabled = {**station.project, "scripts": [script(log, enabled=False)]}
        station.command(ENGINEER, {"kind": "save", "revision": revision, "project": disabled})
        for attempt in (
            lambda: station.run_script(ENGINEER, "s1"),
            lambda: station.set_script_enabled(ENGINEER, "s1", True),
        ):
            with pytest.raises(ValueError, match="Admin access"):
                attempt()
        with pytest.raises(ValueError, match="Unknown script"):
            station.set_script_enabled(ADMIN, "nope", True)
        station.set_script_enabled(ADMIN, "s1", True)
        assert station.project["scripts"][0]["enabled"] is True
        assert entries(station, "Enabled script")[0]["actor"] == "Root"
        # Engineers may still edit an armed script without changing its arming.
        edited = {
            **station.project,
            "scripts": [{**station.project["scripts"][0], "name": "Renamed"}],
        }
        station.command(
            ENGINEER, {"kind": "save", "revision": station.config["revision"], "project": edited}
        )
        assert station.project["scripts"][0] == {**script(log), "name": "Renamed"}
    finally:
        station.journal.close()


def test_script_endpoints_report_status_and_run_for_the_local_user(tmp_path):
    with serve(
        create_station_app(str(tmp_path / "station.db"), widgets=tmp_path / "widgets")
    ) as served:
        station = served.app.state.runtime.station
        project = {
            **station.project,
            "scripts": [script([{"kind": "log", "message": "hi"}], enabled=False)],
        }
        assert (
            served.post(
                "/api/command",
                {"kind": "save", "revision": station.config["revision"], "project": project},
            ).status_code
            == 200
        )
        assert served.get("/api/scripts").json()[0] == {
            "id": "s1",
            "running": False,
            "runs": 0,
            "lastRun": None,
            "result": None,
            "message": "",
            "nextRun": None,
        }
        assert served.post("/api/scripts/s1/run", {}).status_code == 200
        wait_for(lambda: expect_status(served.get("/api/scripts").json()[0], runs=1, result="ok"))
        assert served.post("/api/scripts/s1/enabled", {"enabled": "yes"}).status_code == 400
        assert served.post("/api/scripts/s1/enabled", {"enabled": True}).status_code == 200
        assert served.post("/api/scripts/s1/other", {}).status_code == 404
        assert served.post("/api/scripts/none/run", {}).status_code == 400
        wait_for(
            lambda: expect_status(
                served.get("/api/scripts").json()[0], nextRun=lambda at: at is not None
            )
        )


def expect_status(status, **expected):
    for key, value in expected.items():
        assert value(status[key]) if callable(value) else status[key] == value, (key, status)
