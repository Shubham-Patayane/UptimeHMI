"""An administrator connects a real, encrypted PLC using nothing but the page."""

import json

import pytest

from simulators.opcua.server import DemoServer
from station.server.config import accounts_from
from station.server.projects import create_projects_app
from tests.station.conftest import Loop, Served, cookie_of, spare_port, wait_for
from tests.station.plc_tags import SETPOINT

PASSWORD = "a-long-enough-password"


@pytest.fixture
def plc(tmp_path):
    loop = Loop()
    demo = loop.run(DemoServer(spare_port(), tmp_path / "plc", secure=True).start())
    yield demo
    loop.run(demo.stop())
    loop.close()


def test_a_real_plc_is_approved_trusted_and_connected_from_the_page(tmp_path, plc):
    directory = tmp_path / "projects"
    host = Served(create_projects_app(directory))
    try:
        body = {"action": "create", "id": "line", "name": "Line"}
        assert host.post("/api/projects", body).status_code == 200

        def access():
            return host.get("/api/plc-access/line").json()

        def decide(**body):
            return host.post("/api/plc-access/line", body)

        def command(body):
            stream = host.events("/projects/line/api/stream")
            config = stream.read("config")
            stream.close()
            body = body(config["project"]) if callable(body) else body
            return host.post("/projects/line/api/command", {"revision": config["revision"], **body})

        def use(project):
            return {
                "kind": "save",
                "project": {**project, "opc": {"endpoint": plc.endpoint, "tags": [SETPOINT]}},
            }

        assert command(use).status_code == 200
        assert "not approved" in command({"kind": "opc", "connect": True}).text
        assert decide(action="approve", url="192.168.0.5").status_code == 400
        approved = decide(action="approve", url=plc.endpoint)
        assert approved.status_code == 200, approved.text
        address = {
            "url": plc.endpoint,
            "removable": True,
            "secure": True,
            "login": None,
            "certificate": None,
        }
        assert address in approved.json()["addresses"]
        assert decide(action="approve", url=plc.endpoint).status_code == 400
        in_use = decide(action="withdraw", url=plc.endpoint)
        assert in_use.status_code == 400 and "uses this address" in in_use.text
        assert host.get("/api/plc-access/line/certificate").status_code == 404

        assert command({"kind": "opc", "connect": True}).status_code == 200
        wait_for(lambda: _one(access()["waiting"]), 15)
        [waiting] = access()["waiting"]
        assert waiting["name"] and waiting["until"]
        assert decide(action="trust", fingerprint="nothing").status_code == 400
        trusted = decide(action="trust", fingerprint=waiting["fingerprint"]).json()
        assert not trusted["waiting"] and trusted["trusted"] == [waiting]

        own = host.get("/api/plc-access/line/certificate")
        assert own.status_code == 200 and "attachment" in own.headers["content-disposition"]
        (plc.trusted / "station.der").write_bytes(own.content)

        def online():
            [project] = host.get("/api/projects").json()
            assert project["opc"] == "online"

        wait_for(online, 30, 0.5)
        stream = host.events("/projects/line/api/stream")
        entries = [entry["action"] for entry in stream.read("events")["entries"]]
        stream.close()
        assert "Approved PLC address" in entries and "Trusted PLC certificate" in entries

        back = decide(action="distrust", fingerprint=waiting["fingerprint"]).json()
        assert not back["trusted"] and back["waiting"] == [waiting]
    finally:
        host.close()
    kept = json.loads((directory / ".plc-addresses.json").read_text(encoding="utf-8"))
    assert kept == {"line": [plc.endpoint]}
    again = Served(create_projects_app(directory, resume=False))
    try:
        urls = [item["url"] for item in again.get("/api/plc-access/line").json()["addresses"]]
        assert plc.endpoint in urls
    finally:
        again.close()


def _one(items):
    assert len(items) == 1


def test_only_administrators_decide_and_only_for_their_projects(tmp_path):
    accounts = accounts_from(
        json.dumps(
            {
                "ada": {"role": "admin", "password": PASSWORD},
                "eve": {"role": "engineer", "password": PASSWORD},
                "olga": {"role": "operator", "password": PASSWORD},
                "sam": {"role": "admin", "password": PASSWORD, "projects": ["other"]},
            }
        )
    )
    host = Served(create_projects_app(tmp_path / "projects", accounts=accounts))
    try:

        def sign_in(name):
            answer = host.post("/api/login", {"name": name, "password": PASSWORD})
            assert answer.status_code == 200, answer.text
            return cookie_of(answer)

        ada = sign_in("ada")
        host.app.state.manager.create("line", "Line")
        url = "opc.tcp://192.168.0.5:4840"
        path, body = "/api/plc-access/line", {"action": "approve", "url": url}
        assert host.get(path).status_code == 401
        for name, reads in (("eve", 200), ("olga", 403), ("sam", 403)):
            cookie = sign_in(name)
            assert host.get(path, cookie).status_code == reads
            assert host.post(path, body, cookie).status_code == 403
        assert host.get("/api/plc-access/gone", ada).status_code == 404
        assert host.post(path, body, ada).status_code == 200
        removed = host.post(path, {"action": "withdraw", "url": url}, ada)
        assert url not in removed.text
        demo = removed.json()["addresses"][0]["url"]
        assert host.post(path, {"action": "withdraw", "url": demo}, ada).status_code == 400
    finally:
        host.close()
