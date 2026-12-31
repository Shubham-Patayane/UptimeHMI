"""The usage ping: what it sends and when, what it keeps while offline, and who turns it off."""

import asyncio
import json
import tomllib
from pathlib import Path

import httpx
import pytest

from station.server.config import accounts_from
from station.server.projects import create_projects_app
from station.server.usage_ping import EVERY_MS, KEPT_DAYS, RETRY_MS, SAVE_MS, UsagePing
from station.version import VERSION
from tests.station.conftest import cookie_of, serve

URL = "http://127.0.0.1:9/v1"  # Nobody answers there.
DAY_MS = 24 * 60 * 60_000
NOON = 1_798_718_400_000  # 2026-12-31 12:00 UTC
PASSWORD = "a-long-enough-password"


class Pc:
    """A server PC with a clock and an internet connection that can be cut."""

    def __init__(self, tmp_path, loop):
        self.file, self.loop = tmp_path / "usage-ping.json", loop
        self.now, self.online, self.received = NOON, True, []
        self.ping = self.start()

    def start(self, url=URL):
        return UsagePing(self.file, url, send=self.send, clock=lambda: self.now)

    async def send(self, url, payload):
        assert url == URL
        if not self.online:
            raise httpx.ConnectError("no internet")
        self.received.append(payload)

    def try_to_send(self):
        return self.loop.run(self.ping.send_if_due())


@pytest.fixture
def pc(tmp_path, loop):
    return Pc(tmp_path, loop)


def test_the_version_is_the_released_one():
    project = Path(__file__).parents[3] / "pyproject.toml"
    assert tomllib.loads(project.read_text(encoding="utf-8"))["project"]["version"] == VERSION


def test_the_first_ping_goes_out_at_once_and_the_next_one_after_two_hours(pc):
    pc.ping.count(0)
    assert pc.try_to_send()
    assert pc.received.pop()["days"] == [{"day": "2026-12-31", "minutes": 0}]
    pc.ping.count(3600)
    pc.now += EVERY_MS - 1
    assert not pc.try_to_send()
    pc.now += 1
    assert pc.try_to_send() and not pc.try_to_send()
    [sent] = pc.received
    assert sent == {
        "id": sent["id"],
        "version": VERSION,
        "days": [{"day": "2026-12-31", "minutes": 60}],
    }
    assert len(sent["id"]) == 32
    pc.now += DAY_MS
    pc.ping.count(120)
    assert pc.try_to_send()
    # The first day is sent once more with its final minutes, and only then forgotten.
    assert [day["day"] for day in pc.received[1]["days"]] == ["2026-12-31", "2027-01-01"]
    assert pc.received[1]["id"] == sent["id"]
    assert [day["day"] for day in pc.ping.payload()["days"]] == ["2027-01-01"]


def test_days_without_internet_are_kept_over_a_restart_and_sent_later(pc):
    pc.online = False
    for _ in range(3):
        pc.ping.count(7200)
        assert not pc.try_to_send()
        pc.now += DAY_MS
    pc.online = True
    pc.ping = pc.start()
    assert pc.try_to_send()
    assert [day["minutes"] for day in pc.received[0]["days"]] == [120, 120, 120]


def test_a_failed_ping_waits_an_hour(pc):
    pc.online = False
    pc.ping.count(7200)
    pc.try_to_send()
    pc.online = True
    assert not pc.try_to_send()
    pc.now += RETRY_MS
    assert pc.try_to_send()


def test_a_file_that_is_locked_for_a_moment_loses_nothing(pc, monkeypatch):
    def locked(file, data):
        raise PermissionError("in use")

    with monkeypatch.context() as patch:
        patch.setattr("station.server.usage_ping.save_json", locked)
        pc.ping.count(3600)
        assert pc.try_to_send()
        with pytest.raises(PermissionError):  # An admin must hear that "off" was not stored.
            pc.ping.turn(False)
    pc.ping = pc.start()
    pc.ping.count(60)
    assert json.loads(pc.file.read_text(encoding="utf-8"))["enabled"] is True


def test_only_the_latest_days_are_kept(pc):
    for _ in range(KEPT_DAYS + 5):
        pc.ping.count(60)
        pc.now += DAY_MS
    assert len(pc.ping.payload()["days"]) == KEPT_DAYS


def test_turned_off_it_forgets_everything_and_stays_off(pc):
    pc.ping.count(7200)
    before = pc.ping.payload()["id"]
    pc.ping.turn(False)
    pc.ping.count(7200)
    assert not pc.try_to_send() and pc.received == []
    assert json.loads(pc.file.read_text(encoding="utf-8")) == {"enabled": False}
    pc.ping = pc.start()
    assert not pc.ping.enabled
    pc.ping.turn(True)
    assert pc.ping.enabled and pc.ping.payload()["id"] not in ("", before)


def test_without_an_address_nothing_is_counted_or_stored(pc):
    pc.ping = pc.start(url=None)
    pc.ping.count(7200)
    assert not pc.try_to_send() and not pc.file.exists()
    assert pc.ping.shown() == {"enabled": False, "available": False, "sentAt": None, "next": None}


def test_the_file_is_saved_every_ten_minutes(pc):
    pc.ping.count(60)
    pc.ping.count(60)
    pc.now += SAVE_MS - 1
    assert json.loads(pc.file.read_text(encoding="utf-8"))["days"] == {"2026-12-31": 60}
    pc.now += 1
    pc.ping.count(60)
    assert json.loads(pc.file.read_text(encoding="utf-8"))["days"] == {"2026-12-31": 180}


def test_a_server_pings_when_it_starts_and_saves_when_it_stops(pc):
    async def run():
        pc.ping.start()
        await asyncio.sleep(0.2)
        pc.ping.count(300)
        await pc.ping.stop()

    pc.loop.run(run())
    assert len(pc.received) == 1
    assert pc.start().payload()["days"] == [{"day": "2026-12-31", "minutes": 5}]


def test_only_admins_see_it_and_turn_it_off(tmp_path):
    users = {
        name: {"role": role, "password": PASSWORD}
        for name, role in (("ada", "admin"), ("eve", "engineer"))
    }
    app = create_projects_app(
        tmp_path / "projects", accounts=accounts_from(json.dumps(users)), ping_url=URL
    )
    with serve(app) as host:
        ada, eve = (
            cookie_of(host.post("/api/login", {"name": name, "password": PASSWORD}))
            for name in ("ada", "eve")
        )
        path = "/api/usage-ping"
        assert host.get(path).status_code == 401
        assert host.get(path, eve).status_code == 403
        assert host.post(path, {"enabled": False}, eve).status_code == 403
        assert host.get(path, ada).json()["enabled"] is True
        assert host.post(path, {"enabled": "no"}, ada).status_code == 400
        assert host.post(path, {"enabled": False}, ada).json()["next"] is None
        assert host.get(path, ada).json()["enabled"] is False
    assert json.loads((tmp_path / "usage-ping.json").read_text()) == {"enabled": False}
