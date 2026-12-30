"""Each PLC of a project has a name, its own certificate and a connection test."""

import pytest
from cryptography.hazmat.primitives.serialization import Encoding

from simulators.opcua.server import DemoServer
from station.core.wire import InputError
from station.opc.link_status import merged_status, offline, unreachable
from station.opc.mapping import DEMO_ENDPOINT, parse_source, plc_label
from station.server.projects import create_projects_app
from tests.station.conftest import Loop, Served, spare_port
from tests.station.test_plc_signin import made_elsewhere, upload

A, B = "opc.tcp://10.0.0.1:4840", "opc.tcp://10.0.0.2:4840"


def source(**more):
    return {"endpoint": A, "endpoints": [B], "tags": [], **more}


def test_plcs_have_names():
    named = parse_source(source(names={A: " Boiler house ", B: " "}))
    assert named["names"] == {A: "Boiler house"}
    assert plc_label(named, A) == "Boiler house" and plc_label(named, B) == B
    assert "names" not in parse_source(source()) and "names" not in parse_source(source(names={}))
    for bad in (
        ["Boiler"],
        {A: 1},
        {A: "a\nb"},
        {A: "x" * 41},
        {A: "Boiler", B: "boiler"},
        {"opc.tcp://10.0.0.3:4840": "Gone"},
    ):
        with pytest.raises(InputError):
            parse_source(source(names=bad))


def test_messages_use_the_name():
    held = parse_source(source(names={B: "Chiller"}))
    lost = {**offline(), "state": "retrying", "message": "No answer"}
    good = {**offline(), "state": "online", "lastRead": 1}
    waiting = {**offline(), "state": "connecting"}
    assert merged_status([(A, waiting, set()), (B, lost, set())], held)["message"] == (
        "Chiller: No answer"
    )
    held["tags"] = [{"id": "ua_b", "endpoint": B}]
    status = merged_status([(A, good, set()), (B, lost, {"ua_b"})], held)
    assert unreachable(held, status, {"ua_b"}) == "Chiller"


@pytest.fixture
def host(tmp_path):
    served = Served(create_projects_app(tmp_path / "projects"))
    served.post("/api/projects", {"action": "create", "id": "line", "name": "Line"})
    yield served
    served.close()


def decide(host, **body):
    return host.post("/api/plc-access/line", body)


def address(access, url):
    return next(item for item in access["addresses"] if item["url"] == url)


def test_a_certificate_is_imported_for_one_plc(host):
    certificate, _ = made_elsewhere()
    content = upload(certificate.public_bytes(Encoding.DER))
    body = {"action": "add-trusted", "certificate": content}
    assert decide(host, **body, url=A).status_code == 400
    assert decide(host, **body, url=DEMO_ENDPOINT).status_code == 400
    for url in (A, B):
        assert decide(host, action="approve", url=url).status_code == 200
    access = decide(host, **body, url=A).json()
    held = address(access, A)["certificate"]
    assert held["name"] == "Plant HMI 7" and held["trusted"]
    assert not held["shown"] and not held["differs"]
    assert address(access, B)["certificate"] is None
    distrusted = decide(host, action="distrust", fingerprint=held["fingerprint"]).json()
    assert not address(distrusted, A)["certificate"]["trusted"]
    # Another PLC at the same address later starts without it.
    decide(host, action="withdraw", url=A)
    again = decide(host, action="approve", url=A).json()
    assert address(again, A)["certificate"] is None


def test_one_plc_is_tried_from_the_page(host, tmp_path):
    loop = Loop()
    plc = loop.run(
        DemoServer(spare_port(), tmp_path / "plc", secure=True, login=("hmi", "right")).start()
    )
    url = plc.endpoint

    def attempt():
        answer = host.post("/api/plc-access/line/test", {"url": url})
        assert answer.status_code == 200, answer.text
        return answer.json()

    try:
        assert host.post("/api/plc-access/line/test", {"url": url}).status_code == 400
        certificate, _ = made_elsewhere()
        decide(host, action="approve", url=url)
        wrong = upload(certificate.public_bytes(Encoding.DER))
        decide(host, action="add-trusted", url=url, certificate=wrong)

        first = attempt()
        held = address(first["access"], url)["certificate"]
        assert not first["ok"] and "Check its certificate" in first["message"]
        assert held["shown"] and held["differs"] and not held["trusted"]

        after = decide(host, action="trust", fingerprint=held["fingerprint"]).json()
        assert not address(after, url)["certificate"]["differs"]
        refused = attempt()
        assert not refused["ok"] and "asks for a user name" in refused["message"]

        decide(host, action="login", url=url, name="hmi", password="right")
        unknown = attempt()
        assert not unknown["ok"] and "this server's certificate" in unknown["message"]

        own = host.get("/api/plc-access/line/certificate").content
        (plc.trusted / "station.der").write_bytes(own)
        assert attempt()["ok"]
        decide(host, action="login", url=url, name="hmi", password="wrong")
        assert "refused the user name" in attempt()["message"]
    finally:
        loop.run(plc.stop())
        loop.close()
    gone = attempt()
    assert not gone["ok"] and "Cannot read endpoint" in gone["message"]
