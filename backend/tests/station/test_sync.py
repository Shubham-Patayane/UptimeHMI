import base64
import json
import os
import threading
import uuid
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

import httpx
import pytest

from station.core import wire
from station.runtime.app import create_station_app
from station.storage.journal import Journal
from station.sync.config import Destination, hub_config, station_config
from station.sync.hub import create_hub_app
from station.sync.samples import BATCH_SIZE, SAMPLE_TAG_LIMIT
from station.sync.sender import SyncSender
from tests.station.conftest import Served, equal, serve, spare_port, wait_for

PASSWORD = "v" * 32
TOKENS = {"west": "w" * 32, "east": "e" * 32}
VIEWER = "Basic " + base64.b64encode(f"viewer:{PASSWORD}".encode()).decode()


def hub_app(database=":memory:"):
    return create_hub_app(database, TOKENS, PASSWORD)


def send(host, station, body, token):
    return host.http.post(
        f"/api/stations/{station}/samples",
        content=json.dumps(body),
        headers={"content-type": "application/json", "authorization": token},
    )


def viewed(host, path):
    response = host.http.get(path, headers={"authorization": VIEWER})
    assert response.status_code == 200, path
    return response.json()


def test_sync_is_opt_in_ids_isolate_paths_and_lan_requires_tls_and_unique_credentials():
    assert station_config({}).directory == "data"
    assert station_config({}).sync is None
    env = {"UPTIME_HMI_STATION_ID": "west", "UPTIME_HMI_STATION_TOKEN": TOKENS["west"]}
    config = station_config({**env, "UPTIME_HMI_HUB_URL": "https://hub.example"})
    assert config.directory == os.path.join("data", "stations", "west")
    assert config.sync == Destination("west", "https://hub.example", TOKENS["west"])
    assert (
        station_config({**env, "UPTIME_HMI_HUB_URL": "http://127.0.0.1:4179/"}).sync.origin
        == "http://127.0.0.1:4179"
    )
    for station in ("../west", "West", "a\\b", "com1", "nul", ""):
        with pytest.raises(ValueError):
            station_config({"UPTIME_HMI_STATION_ID": station})
    for origin in (
        "http://192.168.1.5",
        "https://x@y",
        "https://x/path",
        "file:///x",
        "bad",
        "https://x:99999",
    ):
        with pytest.raises(ValueError):
            station_config({**env, "UPTIME_HMI_HUB_URL": origin})
    with pytest.raises(ValueError):
        station_config(env)
    hub = {"UPTIME_HMI_HUB_PASSWORD": PASSWORD, "UPTIME_HMI_HUB_TOKENS": json.dumps(TOKENS)}
    assert hub_config(hub).host == "127.0.0.1"
    with pytest.raises(ValueError, match="CERT"):
        hub_config({**hub, "UPTIME_HMI_HUB_HOST": "192.168.1.5"})
    with pytest.raises(ValueError):
        hub_config({**hub, "UPTIME_HMI_HUB_TOKENS": json.dumps({"west": PASSWORD})})
    with pytest.raises(ValueError) as error:
        hub_config({**hub, "UPTIME_HMI_HUB_TOKENS": PASSWORD})
    assert PASSWORD not in str(error.value)


def test_collector_authenticates_and_rejects_bad_input_and_conflicts():
    with serve(hub_app()) as host:
        auth = f"Bearer {TOKENS['west']}"
        row = {"id": str(uuid.uuid4()), "at": 1000, "values": {"speed": 33, "pump": False}}
        assert host.http.get("/").status_code == 401
        assert host.http.get("/api/stations", headers={"authorization": auth}).status_code == 401
        for token in ("", VIEWER, f"Bearer {TOKENS['east']}"):
            assert send(host, "west", [row], token).status_code == 401
        assert (
            host.http.post(
                "/api/command", content="{}", headers={"authorization": VIEWER}
            ).status_code
            == 404
        )
        wrong_type = host.http.post(
            "/api/stations/west/samples",
            content="[]",
            headers={"authorization": auth, "content-type": "text/plain"},
        )
        assert wrong_type.status_code == 415
        for body in (
            [],
            None,
            row,
            [row, None],
            [{**row, "id": "bad"}],
            [{**row, "at": -1}],
            [{**row, "values": {"speed": "bad"}}],
            [{**row, "kind": "write"}],
            [row] * (BATCH_SIZE + 1),
        ):
            assert send(host, "west", body, auth).status_code == 400
        history = "/api/stations/west/history"
        assert viewed(host, history) == []
        assert send(host, "west", [row], auth).headers["x-uptimehmi-ack"] == row["id"]
        assert send(host, "west", [row], auth).status_code == 204
        conflict = [{**row, "id": str(uuid.uuid4())}, {**row, "at": 2000}]
        assert send(host, "west", conflict, auth).status_code == 409
        assert viewed(host, history) == [row]
        assert viewed(host, f"{history}?since=1001") == []
        marked = {
            **row,
            "id": str(uuid.uuid4()),
            "at": 1500,
            "quality": {
                "speed": {"status": "Good", "sourceAt": 1400, "good": True, "stale": False}
            },
        }
        assert send(host, "west", [marked], auth).status_code == 204
        stored = viewed(host, f"{history}?since=1500")
        assert stored[0]["quality"]["speed"]["sourceAt"] == 1400
        assert (
            host.http.get(f"{history}?limit=501", headers={"authorization": VIEWER}).status_code
            == 400
        )
        assert viewed(host, "/api/stations/east/history") == []
        page = host.http.get("/", headers={"authorization": VIEWER})
        assert "default-src 'none'" in page.headers["content-security-policy"]
        assert "west" in page.text and "speed" in page.text
        assert all(secret not in page.text for secret in (PASSWORD, *TOKENS.values()))


def test_hub_accepts_samples_above_the_old_64_tag_cap():
    with serve(hub_app()) as host:
        auth = f"Bearer {TOKENS['west']}"
        wide = {"id": str(uuid.uuid4()), "at": 1600, "values": {f"t{i}": i for i in range(65)}}
        assert send(host, "west", [wide], auth).status_code == 204
        too_wide = {
            "id": str(uuid.uuid4()),
            "at": 1700,
            "values": {f"t{i}": i for i in range(SAMPLE_TAG_LIMIT + 1)},
        }
        assert send(host, "west", [too_wide], auth).status_code == 400


class _Receipts(BaseHTTPRequestHandler):
    attempts = 0

    def do_POST(self):
        self.rfile.read(int(self.headers["content-length"]))
        type(self).attempts += 1
        self.send_response(204)
        self.send_header("X-UptimeHMI-Ack", str(uuid.uuid4()))
        self.end_headers()

    def log_message(self, *_):
        pass


def test_unrelated_receipt_never_clears_the_outbox(loop):
    fake = ThreadingHTTPServer(("127.0.0.1", 0), _Receipts)
    threading.Thread(target=fake.serve_forever, daemon=True).start()
    journal = Journal(":memory:", "west")
    journal.sample({"pump": True})
    sender = SyncSender(
        journal, Destination("west", f"http://127.0.0.1:{fake.server_address[1]}", TOKENS["west"])
    )
    try:
        loop.call(sender.start)
        wait_for(lambda: _at_least(_Receipts.attempts, 2), timeout=8)
        status = loop.call(sender.status)
        assert status["pending"] == 1
        assert status["state"] == "retrying"
        assert status["lastAckAt"] is None
    finally:
        loop.run(sender.stop())
        journal.close()
        fake.shutdown()
        fake.server_close()


def _at_least(actual, minimum):
    assert actual >= minimum


def test_unconfirmed_rows_outlive_retention_stay_bound_and_drain_after_lost_receipts(
    tmp_path, monkeypatch, loop
):
    path = str(tmp_path / "west.sqlite")
    journal = Journal(path, "west")
    now = wire.now()
    monkeypatch.setattr(wire, "now", lambda: now - 8 * 86_400_000)
    for i in range(BATCH_SIZE + 1):
        journal.sample({"speed": i})
    rows = journal.pending_samples(100)
    monkeypatch.undo()
    journal.close()
    with pytest.raises(ValueError, match="bound"):
        Journal(path, "east")
    paused = Journal(path)
    assert paused.history(0, 100) == []
    paused.sample({"speed": 99})
    assert SyncSender(paused, None).status()["state"] == "paused"
    paused.close()

    with serve(hub_app()) as hub:
        token = TOKENS["west"]
        # A crash after the hub committed but before local confirmation leaves these IDs queued.
        assert send(hub, "west", rows[:BATCH_SIZE], f"Bearer {token}").status_code == 204
        reopened = Journal(path, "west")
        expected = reopened.pending_samples(100)
        assert len(expected) == BATCH_SIZE + 2
        sender = SyncSender(reopened, Destination("west", hub.origin, token))
        try:
            loop.call(sender.start)
            wait_for(lambda: equal(loop.call(sender.status)["pending"], 0))
            assert viewed(hub, "/api/stations/west/history") == expected
            assert loop.call(sender.status)["lastAckAt"]
        finally:
            loop.run(sender.stop())
            reopened.close()


def test_two_stations_keep_controlling_and_recording_through_hub_outages_and_restarts(tmp_path):
    port = spare_port()
    origin = f"http://127.0.0.1:{port}"
    archive = str(tmp_path / "archive.sqlite")

    def start(station_id):
        app = create_station_app(
            str(tmp_path / f"{station_id}.sqlite"),
            sync=Destination(station_id, origin, TOKENS[station_id]),
        )
        host = Served(app)
        host.status = lambda: host.get("/api/sync").json()
        host.history = lambda: host.get("/api/history").json()

        def write(expected, value):
            body = {"kind": "write", "id": "speed", "expected": expected, "value": value}
            assert host.post("/api/command", body).status_code == 200

        host.write = write
        return host

    def hub_get(path):
        response = httpx.get(origin + path, headers={"authorization": VIEWER}, timeout=5)
        assert response.status_code == 200
        return response.json()

    def caught_up(station_id, samples):
        url = f"/api/stations/{station_id}/history?end={samples[-1]['at']}"
        wait_for(lambda: _at_least(len(hub_get(url)), len(samples)), timeout=12)
        local = [{"at": row["at"], "values": row["values"]} for row in samples]
        assert [{"at": row["at"], "values": row["values"]} for row in hub_get(url)] == local

    west, east, hub = start("west"), start("east"), None
    try:
        west.write(70, 44)
        east.write(70, 88)
        wait_for(lambda: _at_least(min(west.status()["pending"], east.status()["pending"]), 2))
        wait_for(lambda: equal(west.status()["state"], "retrying"), timeout=8)
        offline = west.status()
        assert offline["lastAckAt"] is None
        assert offline["stationId"] == "west"
        assert TOKENS["west"] not in json.dumps(offline)
        a, b = west.history(), east.history()
        assert a[-1]["values"]["speed"] == 44
        assert b[-1]["values"]["speed"] == 88

        hub = Served(hub_app(archive), port)
        caught_up("west", a)
        caught_up("east", b)
        wait_for(lambda: equal(west.status()["state"], "online"), timeout=8)
        hub.close()

        west.write(44, 52)
        east.write(88, 61)
        wait_for(lambda: equal(west.status()["state"], "retrying"), timeout=8)
        wait_for(lambda: _at_least(east.status()["pending"], 2))
        outage = west.history()
        assert outage[-1]["values"]["speed"] == 52
        assert east.history()[-1]["values"]["speed"] == 61
        east.close()
        east = start("east")
        recovered = east.history()
        assert recovered[-1]["values"]["speed"] == 70  # simulator reset, no command replay
        assert east.status()["pending"] >= 3

        hub = Served(hub_app(archive), port)
        caught_up("west", outage)
        caught_up("east", recovered)
        stations = hub_get("/api/stations")
        assert [s["latest"]["values"]["speed"] for s in stations] == [52, 70]
    finally:
        for host in (west, east, hub):
            if host:
                host.close()
