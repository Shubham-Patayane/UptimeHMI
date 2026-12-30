"""Connecting this PC to a server from the start window, without a server or a window."""

import threading
from types import SimpleNamespace

import pytest

from station.client import session
from station.storage.files import load_json, save_json

ADDRESS = "192.168.1.20:4188"
AUTHORITY = b"certificate"


class Sequences:
    def __init__(self):
        self.hosted, self.server_off, self.stopped = {}, False, []

    def own_screens(self, machine):
        return "http://127.0.0.1:5000/#screens"

    def overview(self):
        return ["`plant`: sequences hosted here"]

    def stop_all(self, text):
        self.stopped.append(text)
        return 2

    def call(self, result, timeout=None):
        return result


class Logger:
    port, token = 4199, "secret"

    def __init__(self):
        self.sequences = Sequences()

    def summary(self):
        return ["1 project logged"]


@pytest.fixture
def world(monkeypatch, tmp_path):
    """The outside: a server that answers, a browser and the Windows certificate store."""

    held = SimpleNamespace(
        base=tmp_path, opened=[], trusted=[], stopped=[], logger=Logger(), offline=False
    )

    def fetch(host, port):
        if held.offline:
            raise ConnectionRefusedError("refused")
        return AUTHORITY

    monkeypatch.setattr(session.pairing, "fetch_authority", fetch)
    monkeypatch.setattr(session.pairing, "fingerprint", lambda der: "AA:BB")
    monkeypatch.setattr(session.pairing, "verify_trusted", lambda *args: None)
    monkeypatch.setattr(
        session.pairing, "trust_on_windows", lambda der, folder: held.trusted.append(der)
    )
    monkeypatch.setattr(session, "start_logger", lambda *args: held.logger)
    monkeypatch.setattr(session, "stop_logger", held.stopped.append)
    monkeypatch.setattr(session.webbrowser, "open", held.opened.append)
    return held


def _paired(world, **more):
    file = world.base / "client" / "client.json"
    save_json(file, {"server": ADDRESS, "pinned": {ADDRESS: "AA:BB"}, **more})
    return session.ClientSession(world.base)


def test_a_new_server_is_trusted_only_after_the_fingerprint_was_compared(world):
    client = session.ClientSession(world.base)
    client.connect(ADDRESS, "plant")
    assert client.describe()["state"] == "confirm"
    assert client.describe()["fingerprint"] == "AA:BB"
    assert not world.trusted and not world.opened

    client.confirm(True)
    shown = client.describe()
    assert shown["state"] == "connected" and shown["fingerprint"] is None
    assert shown["activity"] == ["1 project logged", "`plant`: sequences hosted here"]
    assert world.trusted == [AUTHORITY]
    assert world.opened == [f"https://{ADDRESS}/projects/plant/#screens&logger=4199.secret"]
    held = load_json(world.base / "client" / "client.json")
    assert held["pinned"] == {ADDRESS: "AA:BB"} and held["machine"] == "plant"


def test_a_different_fingerprint_connects_nothing(world):
    client = session.ClientSession(world.base)
    client.connect(ADDRESS)
    client.confirm(False)
    assert client.describe()["state"] == "off"
    assert not world.trusted and not world.opened
    assert not (world.base / "client" / "client.json").exists()


def test_a_server_with_another_identity_is_refused(world, monkeypatch):
    client = _paired(world)
    monkeypatch.setattr(session.pairing, "fingerprint", lambda der: "CC:DD")
    client.connect(ADDRESS)
    shown = client.describe()
    assert shown["state"] == "off" and "different identity" in shown["problem"]
    assert not world.trusted and not world.opened


def test_a_wrong_address_is_explained(world):
    client = session.ClientSession(world.base)
    client.connect("plant")
    assert "IPv4" in client.describe()["problem"]


def test_a_server_that_is_off_is_explained_unless_this_pc_runs_projects(world, monkeypatch):
    client = _paired(world)
    world.offline = True
    client.connect(ADDRESS)
    assert "Cannot connect" in client.describe()["problem"]

    monkeypatch.setattr(session, "kept_authority", lambda *args: AUTHORITY)
    client.connect(ADDRESS)
    assert client.describe()["state"] == "off"
    assert world.stopped == [world.logger]

    world.logger.sequences.hosted = {"plant": object()}
    world.logger.sequences.server_off = True
    client.connect(ADDRESS)
    assert client.describe()["serverOff"]
    assert world.opened == ["http://127.0.0.1:5000/#screens&logger=4199.secret"]


@pytest.mark.parametrize(
    ("held", "view"),
    [({}, "browser"), ({"kiosk": True}, "full"), ({"kiosk": True, "view": "window"}, "window")],
)
def test_where_the_screens_open(world, held, view):
    assert _paired(world, **held).view == view


def test_a_window_of_this_app_is_closed_with_the_connection(world, monkeypatch):
    ended = []

    class Window:
        def poll(self):
            return None

    calls = []
    monkeypatch.setattr(session, "open_panel", lambda *args: calls.append(args) or Window())
    monkeypatch.setattr(session, "end", ended.append)
    client = _paired(world)
    client.connect(ADDRESS, view="full")
    assert calls[0][2] is True and not world.opened
    client.disconnect()
    assert len(ended) == 1 and world.stopped == [world.logger]
    assert client.describe()["state"] == "off"


def test_sequences_stop_without_a_sign_in(world):
    client = _paired(world)
    assert client.stop_sequences() == 0
    client.connect(ADDRESS)
    assert client.stop_sequences() == 2
    assert world.logger.sequences.stopped[0].startswith("Local stop on")


def test_a_client_pc_connects_by_itself_once_the_server_answers(world, monkeypatch):
    monkeypatch.setattr(session, "RETRY_SECONDS", 0.05)
    client, done = _paired(world), threading.Event()
    world.offline = True
    client.connect_by_itself(done.set)
    assert not done.wait(0.3)
    assert client.describe()["retrying"]
    world.offline = False
    assert done.wait(5)
    assert client.connected


def test_a_pc_without_a_server_waits_for_the_form(world):
    client = session.ClientSession(world.base)
    client.connect_by_itself(lambda: pytest.fail("nothing to connect to"))
    assert not client.describe()["retrying"]
