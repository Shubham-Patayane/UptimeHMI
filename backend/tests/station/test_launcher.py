import sys

import pytest

from station.client import desktop, launcher, server_setup, session, start_panel
from station.storage.files import load_json, save_json


def test_settings_files_survive_a_round_trip_and_a_broken_file(tmp_path):
    file = tmp_path / "client" / "client.json"
    assert load_json(file) == {}
    save_json(file, {"server": "10.0.0.5:4188"})
    assert load_json(file) == {"server": "10.0.0.5:4188"}
    for broken in ("{", "[1]"):
        file.write_text(broken, encoding="utf-8")
        assert load_json(file) == {}


def test_the_data_folder_can_be_moved(monkeypatch, tmp_path):
    monkeypatch.setenv("UPTIME_HMI_HOME", str(tmp_path))
    assert desktop.home() == tmp_path


def test_another_mode_runs_this_program_again(monkeypatch):
    assert desktop.command("--client") == [
        sys.executable,
        "-m",
        "station.client.launcher",
        "--client",
    ]
    monkeypatch.setattr(sys, "frozen", True, raising=False)
    assert desktop.command("--client") == [sys.executable, "--client"]


def test_server_addresses():
    assert session.parse_address(" 192.168.1.20 ") == ("192.168.1.20", 4188)
    assert session.parse_address("192.168.1.20:5000") == ("192.168.1.20", 5000)
    for wrong in ("plant", "192.168.1.20:0", "192.168.1.20:70000", "192.168.1.20:x"):
        with pytest.raises((OSError, ValueError)):
            session.parse_address(wrong)


@pytest.mark.parametrize(
    ("arguments", "configured", "expected"),
    [
        (["--server"], True, ("server", {})),
        # A server that is not set up yet has its form in the start window.
        (["--server"], False, ("start", {"client": False})),
        (["--client"], False, ("start", {"client": True})),
        ([], False, ("start", {"client": False})),
        (["--panel", "https://10.0.0.5:4188/projects", "--kiosk"], False, ("panel", {})),
    ],
)
def test_each_flag_starts_its_part(monkeypatch, tmp_path, arguments, configured, expected):
    calls = []

    def part(name):
        return lambda *args, **more: calls.append((name, more, args))

    monkeypatch.setattr(launcher, "run_server", part("server"))
    monkeypatch.setattr(launcher, "run_panel", part("panel"))
    monkeypatch.setattr(start_panel, "run", part("start"))
    monkeypatch.setenv("UPTIME_HMI_HOME", str(tmp_path))
    monkeypatch.setattr(sys, "argv", ["uptimehmi-app", *arguments])
    if configured:
        save_json(server_setup.server_file(tmp_path), {"host": "127.0.0.1", "port": 1})
    launcher.main()
    [(name, more, args)] = calls
    assert (name, more) == expected
    if name == "panel":
        assert args == ("https://10.0.0.5:4188/projects", tmp_path / "client" / "window", True)
    else:
        assert args == (tmp_path,)
