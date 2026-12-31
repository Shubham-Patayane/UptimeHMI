"""The problem report: what is taken out of it, what stays, and who may download it."""

import io
import json
import re
import zipfile

import pytest

from station.client import start_panel
from station.server.config import accounts_from
from station.server.projects import create_projects_app
from station.storage.files import save_json
from station.support import report
from station.support.scrub import Scrubber
from tests.station.conftest import cookie_of, serve

PASSWORD = "a-long-enough-password"


@pytest.mark.parametrize(
    ("text", "clean"),
    [
        ("lost 192.168.1.20:4840", "lost address-1:4840"),
        ("on 127.0.0.1:4188", "on 127.0.0.1:4188"),
        ("opc.tcp://plc-hall3:4840/ua", "opc.tcp://address-1:4840/ua"),
        ("opc.tcp://eve:pw@10.0.0.9/ua", "opc.tcp://address-1/ua"),
        ("url 'https://hooks.example.com/services/T0/B1'", "url 'https://address-1/…'"),
        ("https://uptimehmi.com/docs", "https://uptimehmi.com/docs"),
        ("from fe80::1c2d:3e4f:5a6b:7c8d", "from address-1"),
        ("at 01:39:33,491 in 0:01:36", "at 01:39:33,491 in 0:01:36"),
        ("to eve@plant.example", "to mail-1"),
        ("fingerprint AB:CD:EF:01:23:45:67:89", "fingerprint fingerprint-1"),
        ('{"password": "hunter two", "a": 1}', '{"password": [removed], "a": 1}'),
        ("PlcPassword='a b' x", "PlcPassword=[removed] x"),
        ("api_key=abc123", "api_key=[removed]"),
        ("Authorization: Bearer abcdefgh.12", "Authorization: Bearer [removed]"),
        ("id " + "ab" * 16, "id [removed]"),
        ("-----BEGIN PRIVATE KEY-----\nMII\n-----END PRIVATE KEY-----", "[removed]"),
        (
            r'File "C:\Users\eve\app\station\opc\link.py", line 7',
            r'File "…\station\opc\link.py", line 7',
        ),
        (r"'C:\\Users\\eve\\Acme line\\a.csv'", r"'…\a.csv'"),
        (r"\\nas\acme\a.csv", r"…\a.csv"),
        ("version 3.15.0 and 0.1.0b1", "version 3.15.0 and 0.1.0b1"),
    ],
)
def test_private_shapes_are_replaced(text, clean):
    assert Scrubber()(text) == clean


def test_known_names_get_the_same_stand_in_everywhere():
    clean = Scrubber({"user": ["eve", "admin"], "project": ["line-01", "Line 1", "7"]}, ["s3cret!"])
    assert clean("Eve deleted line-01, eve likes s3cret! 7 every day") == (
        "user-1 deleted project-2, user-1 likes [removed] 7 every day"
    )
    assert clean("the admin of LINE 1") == "the admin of project-1"


@pytest.fixture
def base(tmp_path, monkeypatch):
    monkeypatch.setenv("USERNAME", "sam.smith")
    monkeypatch.setenv("COMPUTERNAME", "HALL3-PC")
    accounts = {"eve": {"role": "admin", "password": PASSWORD}}
    server = {"host": "192.168.0.102", "port": 4188, "accounts": accounts}
    save_json(tmp_path / "server" / "server.json", server)
    folder = tmp_path / "data" / "projects" / "press-shop"
    save_json(
        folder / "opc-client" / "logins.json",
        {"opc.tcp://x:1": {"name": "plcuser", "password": "plcpass"}},
    )
    logs = tmp_path / "logs"
    logs.mkdir()
    (logs / "server.log").write_text(
        f"Project press-shop deleted by eve on HALL3-PC\nsam.smith {PASSWORD} plcuser plcpass\n",
        encoding="utf-8",
    )
    return tmp_path


def read(content):
    with zipfile.ZipFile(io.BytesIO(content)) as archive:
        return {
            name: archive.read(name).decode().replace("\r\n", "\n") for name in archive.namelist()
        }


def test_the_report_of_a_pc_holds_its_state_but_no_names(base):
    files = read(report.problem_report(base, addresses=["192.168.0.104"], parts=["Part server: x"]))
    assert sorted(files) == ["logs/server.log", "report.txt"]
    assert "an address this PC does not have now" in files["report.txt"]
    assert "Project project-1: no database" in files["report.txt"]
    assert "Part server: x" in files["report.txt"]
    assert re.match(r"Project project-1 deleted by user-\d on pc-\d\s", files["logs/server.log"])
    everything = "".join(files.values())
    private = ("eve ", "HALL3", "smith", PASSWORD, "plcuser", "plcpass", "press-shop", "192.168")
    assert [text for text in private if text in everything] == []


def test_only_the_end_of_a_long_log_is_kept(base, monkeypatch):
    monkeypatch.setattr(report, "LOG_BYTES", 40)
    (base / "logs" / "server.log").write_text("first line\n" * 9 + "the end\n", encoding="utf-8")
    log = read(report.problem_report(base))["logs/server.log"]
    assert log.startswith("(only the last part") and log.endswith("first line\nthe end\n")
    assert log.count("first") == 2


def test_only_admins_download_the_report_of_a_server(tmp_path):
    users = {
        n: {"role": r, "password": PASSWORD} for n, r in (("ada", "admin"), ("eve", "engineer"))
    }
    app = create_projects_app(
        tmp_path / "data" / "projects", accounts=accounts_from(json.dumps(users))
    )
    with serve(app) as host:
        ada, eve = (
            cookie_of(host.post("/api/login", {"name": name, "password": PASSWORD}))
            for name in ("ada", "eve")
        )
        host.post("/api/projects", {"action": "create", "id": "press", "name": "Press shop"}, ada)
        path = "/api/problem-report"
        assert host.get(path).status_code == 401
        assert host.get(path, eve).status_code == 403
        reply = host.get(path, ada)
    assert ".zip" in reply.headers["content-disposition"]
    text = read(reply.content)["report.txt"]
    assert "Project project-" in text and "Press" not in text and "press" not in text


def test_the_start_window_saves_a_report_where_the_person_says(base, monkeypatch):
    target = base / "chosen.zip"

    class Window:
        def create_file_dialog(self, kind, save_filename):
            assert save_filename.endswith(".zip")
            return str(target)

    panel = start_panel.StartPanel(base)
    panel._window = Window()
    assert panel.save_report() == str(target)
    assert "Part server: not started" in read(target.read_bytes())["report.txt"]
    opened = []
    monkeypatch.setattr(start_panel.webbrowser, "open", opened.append)
    panel.open_issue()
    assert "issues/new" in opened[0]
