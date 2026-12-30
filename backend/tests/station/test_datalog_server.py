"""The server's side of logging: rights, sync plan and filling in for a PC."""

import json

from station.core import wire
from station.datalog import (
    SyncPlans,
    iso,
)
from tests.station.conftest import wait_for
from tests.station.datalog_setup import Host, create_logged_projects, ensure, text


def test_only_operators_with_project_access_can_log_and_grants_follow_account_changes(tmp_path):
    host = Host(tmp_path)
    try:
        admin = create_logged_projects(host)
        viewer, op = host.login("viewer"), host.login("op")
        assert host.grant("").status_code == 401
        assert host.grant(viewer).status_code == 403
        assert host.grant(op, project="south").status_code == 403
        assert host.grant(op, project="west").status_code == 404
        assert host.grant(op, client="Not Safe").status_code == 400
        token = host.grant(op).json()["token"]
        bearer = {"authorization": f"Bearer {token}"}
        live = host.get("/api/datalog/north/samples?rate=10", **bearer)
        assert live.status_code == 200
        assert set(live.json()) == {"epoch", "seq", "now", "updates", "sources"}
        assert host.get("/api/datalog/north/samples?rate=3", **bearer).status_code == 400
        assert (
            host.get("/api/datalog/north/samples?rate=1", authorization="Bearer nope").status_code
            == 401
        )
        assert host.get("/api/datalog/south/samples?rate=1", **bearer).status_code == 403
        assert host.get("/projects/north/api/datalog/samples?rate=1", viewer).status_code == 403
        assert host.get("/projects/north/api/datalog/samples?rate=1", op).status_code == 200
        chunk = {
            "seq": 1,
            "tags": ["level"],
            "rows": [[1000, [1]]],
            "formats": ["csv"],
            "rotation": 60,
        }
        assert (
            host.http.post(
                "/api/datalog/north/upload",
                content=json.dumps({"chunks": [chunk]}),
                headers={**bearer, "content-type": "application/json"},
            ).status_code
            == 403
        )
        assert (
            host.post(
                "/api/datalog/north/upload",
                {"chunks": [{**chunk, "rows": [[1000, [1, 2]]]}]},
                **bearer,
            ).status_code
            == 400
        )
        stored = host.post("/api/datalog/north/upload", {"chunks": [chunk]}, **bearer)
        assert stored.status_code == 204
        assert stored.headers["x-uptimehmi-ack"] == "1"
        assert (
            host.post("/api/datalog/north/upload", {"chunks": [chunk]}, **bearer).headers[
                "x-uptimehmi-ack"
            ]
            == "1"
        )
        [csv] = (tmp_path / "north" / "datalog" / "pc-1").glob("north_*.csv")
        assert text(csv).splitlines() == ["timestamp,level", f"{iso(1000)},1"]

        assert host.get("/api/datalog/north/check", **bearer).json() == {
            "user": "op",
            "role": "operator",
            "client": "pc-1",
        }
        newer = host.grant(op).json()["token"]
        assert host.get("/api/datalog/north/check", **bearer).status_code == 200
        assert (
            host.get("/api/datalog/north/check", authorization=f"Bearer {newer}").status_code == 200
        )
        assert host.get("/api/datalog/north/check", **bearer).status_code == 401
        assert host.http.delete("/api/accounts/op", headers={"cookie": admin}).status_code == 200
        assert (
            host.get("/api/datalog/north/check", authorization=f"Bearer {newer}").status_code == 401
        )
    finally:
        host.close()


def test_a_clients_last_contact_moves_forward(tmp_path, monkeypatch):
    plans = SyncPlans(tmp_path / "sync.json")
    monkeypatch.setattr(wire, "now", lambda: 1000)
    plans.contact("north", "pc-1", pending=2)
    monkeypatch.setattr(wire, "now", lambda: 5000)
    plans.contact("north", "pc-1", synced=5000)
    [client] = plans.clients("north")
    assert client == {"client": "pc-1", "pending": 2, "synced": 5000, "seen": 5000}


def test_engineers_set_the_sync_plan_ask_for_a_sync_and_log_on_the_server(tmp_path):
    host = Host(tmp_path)
    try:
        admin = create_logged_projects(host)
        op = host.login("op")
        bearer = {"authorization": f"Bearer {host.grant(op).json()['token']}"}
        assert host.get("/api/datalog/north/plan?pending=3", **bearer).json() == {
            "every": 0,
            "request": 0,
            "cover": True,
        }
        assert host.post("/api/datalog/north/schedule", {"every": 60}, op).status_code == 403
        assert host.post("/api/datalog/north/schedule", {"every": 30}, admin).status_code == 400
        assert host.post("/api/datalog/north/schedule", {"every": 60}, admin).json()["every"] == 60
        assert host.post("/api/datalog/north/sync-now", {}, op).status_code == 403
        requested = host.post("/api/datalog/north/sync-now", {}, admin).json()["request"]
        assert requested > 0
        assert host.get("/api/datalog/north/plan?pending=2", **bearer).json() == {
            "every": 60,
            "request": requested,
            "cover": True,
        }
        overview = host.get("/api/datalog/north/server", op).json()
        assert overview["every"] == 60
        assert [(c["client"], c["pending"], c["synced"]) for c in overview["clients"]] == [
            ("pc-1", 2, None)
        ]
        assert host.get("/api/datalog/south/server", op).status_code == 403

        source = host.get("/api/datalog/north/source", **bearer).json()
        assert set(source) == {"opc", "approved", "trusted"} and "endpoint" in source["opc"]

        assert (
            host.post("/api/datalog/north/server-logging", {"enabled": True}, op).status_code == 403
        )
        bad = {"enabled": True, "tags": ["level"], "rate": 3, "formats": ["csv"], "rotation": 60}
        assert host.post("/api/datalog/north/server-logging", bad, admin).status_code == 400
        status = host.post("/api/datalog/north/server-logging", {**bad, "rate": 2}, admin).json()
        assert status["config"]["rate"] == 2 and status["config"]["sync"] is False
        folder = tmp_path / "north" / "datalog-server"
        wait_for(lambda: ensure(any(folder.glob("north_*.csv"))), timeout=20)
        assert (
            text(next(folder.glob("north_*.csv"))).splitlines()[0]
            == "timestamp,level,level.quality,level.sourceAt"
        )
        assert json.loads((tmp_path / ".datalog" / "server.json").read_text())["north"]["rate"] == 2
        off = host.post(
            "/api/datalog/north/server-logging", {**bad, "rate": 2, "enabled": False}, admin
        ).json()
        assert off["state"] == "off"
    finally:
        host.close()


def test_the_server_fills_in_only_for_a_pc_that_should_log_and_may(tmp_path):
    host = Host(tmp_path)
    try:
        admin = create_logged_projects(host)
        op = host.login("op")
        bearer = {"authorization": f"Bearer {host.grant(op).json()['token']}"}
        config = {
            "enabled": True,
            "tags": ["level"],
            "rate": 2,
            "formats": ["csv"],
            "rotation": 60,
            # A path of the PC, which means nothing on the server.
            "directory": "C:\\logs",
            "sync": False,
            "source": "plc",
        }

        def report(state="logging", **changes):
            body = {"name": "Line PC", "state": state, "config": {**config, **changes}}
            return host.post("/api/datalog/north/presence", body, **bearer).status_code

        assert host.post("/api/datalog/north/presence", {}).status_code == 401
        assert report("dancing") == 400
        assert report(rate=3) == 400
        assert report() == 204
        assert host.get("/api/clients", op).status_code == 403
        (listed,) = host.get("/api/clients", admin).json()
        assert listed["online"] and listed["name"] == "Line PC"
        assert listed["projects"][0]["logging"]["state"] == "logging"

        cover = host.app.state.log_cover
        cover.stop()  # step by hand
        (key,) = cover.known
        item = cover.known[key]
        assert item["config"]["directory"] == str(
            (tmp_path / "north" / "datalog-cover" / key[1]).resolve()
        )
        forget = {"project": "north", "client": key[1]}
        assert host.post("/api/clients/forget", forget, op).status_code == 403
        assert host.post("/api/clients/forget", forget, admin).status_code == 409, "still connected"
        assert not cover._needed(key, item)
        item["seen"] = item["good"] = 0
        assert cover._needed(key, item)

        # Each reason alone keeps the server from logging.
        fill_in = "/api/datalog/north/fill-in"
        assert host.post(fill_in, {"cover": False}, op).status_code == 403
        assert host.post(fill_in, {"cover": "no"}, admin).status_code == 400
        assert host.post(fill_in, {"cover": False}, admin).status_code == 200
        assert not cover._needed(key, item)
        assert host.post(fill_in, {"cover": True}, admin).json()["cover"] is True
        assert not cover._needed(key, {**item, "user": "gone"})
        assert not cover._needed(key, {**item, "user": "viewer"})
        assert not cover._needed(key, {**item, "config": {**item["config"], "enabled": False}})
        own = {**config, "sync": False}
        assert host.post("/api/datalog/north/server-logging", own, admin).status_code == 200
        assert not cover._needed(key, item), "the server logs these signals already"
        assert cover._needed(key, {**item, "config": {**item["config"], "rate": 10}})
        assert host.post("/api/clients/forget", forget, admin).json() == []
    finally:
        host.close()
