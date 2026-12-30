"""OPC UA endpoints, tags and secured sessions."""

import asyncio
import copy
import shutil

import pytest

from simulators.opcua.server import DemoServer
from station.core import wire
from station.core.project import parse_project
from station.opc import OpcLink, approved_endpoints
from station.opc import session as session_module
from station.opc.mapping import DEMO_ENDPOINT, DEMO_ENDPOINTS, empty_source, node_id, parse_source
from station.runtime.app import create_station_app
from station.runtime.station import Station
from station.widgets.screens import BASE_LAYER, DEFAULT_STYLE
from tests.station.conftest import Loop, equal, serve, spare_port, wait_for
from tests.station.opc_setup import TANK

ENGINEER = {"name": "Sam", "role": "engineer", "local": False}


RUNNING = {
    "id": "ua_running",
    "label": "Heat pump running",
    "type": "boolean",
    "unit": "",
    "min": 0,
    "max": 1,
    "node": "ns=1;s=HeatPumpRunning",
    "writable": False,
}


def test_exact_allowlist_node_id_and_read_only_mapping_validation():
    endpoint = "opc.tcp://127.0.0.1:4849/test"
    assert approved_endpoints(f" {endpoint},,{DEMO_ENDPOINT},{endpoint}") == [
        *DEMO_ENDPOINTS,
        endpoint,
    ]
    for invalid in (
        "http://localhost:8443/",
        "opc.tcp://x:0",
        "opc.tcp://x:65536",
        "opc.tcp://user@x:4840",
    ):
        with pytest.raises(ValueError):
            approved_endpoints(invalid)
    link = OpcLink(approved_endpoints(endpoint))
    with pytest.raises(ValueError, match="not approved"):
        link.connect({"endpoint": f"{endpoint}/", "tags": []})
    for invalid in ("ns=65536;i=1", "i=4294967296", "s=", "ns=1;s=abc\n", "RootFolder"):
        with pytest.raises(ValueError):
            node_id(invalid)
    guid = "ns=2;g=11111111-2222-3333-4444-555555555555"
    assert node_id(guid) == guid
    for invalid in (
        {"id": "speed"},
        {"writable": 1},
        {"writable": "yes"},
        {"max": float("nan")},
        {"min": 90},
        {"label": ""},
        {"type": "string"},
        {"min": True},
    ):
        with pytest.raises(ValueError):
            parse_source({"endpoint": endpoint, "tags": [{**TANK, **invalid}]})
    with pytest.raises(ValueError, match="already mapped"):
        parse_source({"endpoint": endpoint, "tags": [TANK, {**TANK, "id": "ua_other"}]})
    with pytest.raises(ValueError, match="Invalid"):
        parse_source({"endpoint": endpoint, "tags": [TANK, {**RUNNING, "id": TANK["id"]}]})
    with pytest.raises(ValueError, match="256"):
        parse_source({"endpoint": endpoint, "tags": [TANK] * 257})
    many = [{**TANK, "id": f"ua_t{i}", "node": f"ns=1;s=T{i}"} for i in range(33)]
    assert len(parse_source({"endpoint": endpoint, "tags": many})["tags"]) == 33


def test_bindings_persist_without_auto_connect_and_ua_cannot_drive_controls(tmp_path):
    database = str(tmp_path / "station.sqlite")
    station = Station(database)
    revision, project = station.config["revision"], station.project
    published = {
        **project,
        "opc": {"endpoint": DEMO_ENDPOINT, "tags": [TANK, RUNNING]},
        "layout": {
            "pages": [
                {
                    "id": "p",
                    "name": "Panel",
                    "width": 1280,
                    "height": 800,
                    "scaling": "fit-width",
                    "useTemplate": True,
                    "layers": [BASE_LAYER],
                    "widgets": [
                        {
                            "id": "w",
                            "tag": TANK["id"],
                            "label": "P",
                            "kind": "gauge",
                            "layer": "base",
                            "x": 20,
                            "y": 20,
                            "w": 220,
                            "h": 190,
                            "style": dict(DEFAULT_STYLE),
                        }
                    ],
                }
            ],
            "components": [],
            "template": None,
        },
    }
    try:
        legacy = {key: value for key, value in project.items() if key != "opc"}
        assert parse_project(legacy)["opc"] == empty_source()
        station.command(ENGINEER, {"kind": "save", "revision": revision, "project": published})
        assert station.opc.status["state"] == "off"
        with pytest.raises(ValueError, match="current project"):
            station.command(ENGINEER, {"kind": "opc", "connect": True, "revision": revision})
        with pytest.raises(ValueError, match="read-only"):
            station.command(
                ENGINEER, {"kind": "write", "id": TANK["id"], "expected": 1, "value": 2}
            )
        with pytest.raises(ValueError, match="binding"):
            parse_project({**published, "opc": empty_source()})
        with pytest.raises(ValueError, match="read-only"):
            parse_project(
                {
                    **published,
                    "program": {
                        "name": "Bad",
                        "steps": [{"kind": "write", "tag": RUNNING["id"], "value": True}],
                    },
                }
            )
        controls = copy.deepcopy(published)
        controls["layout"]["pages"][0]["widgets"][0]["kind"] = "setpoint"
        with pytest.raises(ValueError, match="binding"):
            parse_project(controls)
    finally:
        station.journal.close()
    reopened = Station(database)
    try:
        reopened.tick()
        assert reopened.project == published
        assert reopened.opc.status["state"] == "off"
        assert TANK["id"] not in reopened.values
    finally:
        reopened.journal.close()


def test_anonymous_demo_binds_loopback_only_and_other_ports_cannot_use_insecure_sessions(
    tmp_path, loop
):
    demo = loop.run(DemoServer(spare_port(), tmp_path).start())
    opc = OpcLink([demo.endpoint], tmp_path / "client")
    try:
        assert demo.endpoint.startswith("opc.tcp://127.0.0.1:")
        loop.call(lambda: opc.connect({"endpoint": demo.endpoint, "tags": []}))
        wait_for(lambda: equal(opc.status["state"], "retrying"), timeout=15)
        assert demo.sessions == 0
        assert opc.values == {}
    finally:
        loop.run(opc.shut_down())
        loop.run(demo.stop())


def test_secure_loopback_trust_browse_publish_stream_sample_rebind_and_shutdown(
    tmp_path, monkeypatch
):
    demo_loop = Loop()
    port = spare_port()
    demo = demo_loop.run(DemoServer(port, tmp_path, secure=True).start())
    endpoint = demo.endpoint
    client_root = tmp_path / "client"
    opc = OpcLink(approved_endpoints(endpoint), client_root)
    try:
        with serve(create_station_app(":memory:", opc=opc)) as host:

            def command(body):
                response = host.post("/api/command", body)
                assert response.status_code == 200, response.text

            def browse(node):
                return host.http.get("/api/opc/browse", params={"node": node}).json()

            feed = host.events("/api/stream")
            assert host.get("/api/opc/endpoints").json() == [*DEMO_ENDPOINTS, endpoint]
            assert host.get("/api/opc/browse?node=i%3D85").status_code == 400
            initial = feed.read("config")
            command(
                {
                    "kind": "save",
                    "revision": initial["revision"],
                    "project": {**initial["project"], "opc": {"endpoint": endpoint, "tags": []}},
                }
            )
            config = feed.read("config", lambda c: c["project"]["opc"]["endpoint"] == endpoint)
            revision, project = config["revision"], config["project"]
            connect = {"kind": "opc", "revision": revision, "connect": True}
            command(connect)
            wait_for(lambda: equal(opc.status["state"], "retrying"), timeout=15)
            assert "certificate" in opc.status["message"].lower()
            assert demo.sessions == 0
            assert list((client_root / "rejected").glob("*.der"))
            command({**connect, "connect": False})
            wait_for(lambda: equal(opc._pending, None))

            # Only the two certificates generated by this test are trusted.
            (client_root / "trusted" / "certs").mkdir(parents=True, exist_ok=True)
            shutil.copy(demo.server_der, client_root / "trusted" / "certs" / "demo.der")
            shutil.copy(
                client_root / "own" / "certs" / "client_certificate.der",
                demo.trusted / "station.der",
            )
            command(connect)
            wait_for(
                lambda: equal(opc.status["state"], "online", opc.status["message"]), timeout=15
            )
            objects = browse("i=85")
            folder = next(item for item in objects["items"] if item["label"] == "UptimeHmi")
            assert folder["folder"]
            variables = browse(folder["node"])
            assert variables["truncated"] is False
            types = {item["node"]: item.get("type") for item in variables["items"]}
            assert types[RUNNING["node"]] == "boolean"
            assert types[TANK["node"]] == "number"
            assert host.get("/api/opc/browse?node=invalid").status_code == 400

            tags = [
                TANK,
                RUNNING,
                {**TANK, "id": "ua_bad", "node": "ns=1;s=Missing"},
                {**TANK, "id": "ua_wrong", "node": "ns=1;s=CircPumpRunning"},
            ]
            command(
                {
                    "kind": "save",
                    "revision": revision,
                    "project": {**project, "opc": {"endpoint": endpoint, "tags": tags}},
                }
            )
            saved = feed.read("config")
            live = feed.read("feed", lambda f: wire.is_number(f["values"].get("ua_tank")))
            assert live["opc"]["state"] == "online"
            assert isinstance(live["values"]["ua_running"], bool)
            assert wire.is_number(live["values"]["level"])
            assert "ua_bad" not in live["values"] and "ua_wrong" not in live["values"]
            assert "BadNodeIdUnknown" in live["opc"]["faults"]["ua_bad"]
            assert "mismatched" in live["opc"]["faults"]["ua_wrong"]
            feed.read(
                "feed",
                lambda f: (
                    wire.is_number(f["values"].get("ua_tank"))
                    and f["values"]["ua_tank"] != live["values"]["ua_tank"]
                ),
            )
            assert any(
                wire.is_number(s["values"].get("ua_tank")) for s in host.get("/api/history").json()
            )
            with monkeypatch.context() as patch:
                patch.setattr(wire, "now", lambda: live["at"] + 60_000)
                assert opc.values == {}
                assert opc.status["state"] == "retrying"
            command(
                {
                    "kind": "save",
                    "revision": saved["revision"],
                    "project": {**project, "opc": {"endpoint": endpoint, "tags": [RUNNING]}},
                }
            )
            assert "ua_tank" not in opc.values
            wait_for(lambda: equal(type(opc.values.get("ua_running")), bool))
            assert demo.sessions == 1

            demo_loop.run(demo.stop())
            wait_for(lambda: equal(opc.status["state"], "retrying"), timeout=15)
            assert opc.values == {}
            demo = demo_loop.run(DemoServer(port, tmp_path, secure=True).start())
            wait_for(
                lambda: equal(type(opc.values.get("ua_running")), bool, opc.status["message"]),
                timeout=25,
            )
            assert demo.sessions == 1
            feed.close()
        assert opc.status["state"] == "off"
        assert opc.values == {}
        wait_for(lambda: equal(demo.sessions, 0))
    finally:
        demo_loop.run(demo.stop())
        demo_loop.close()


def test_one_endpoint_projects_still_parse_and_extra_endpoints_are_optional():
    endpoint = "opc.tcp://127.0.0.1:4849/test"
    parsed = parse_source({"endpoint": endpoint, "tags": [TANK]})
    assert parsed == {"endpoint": endpoint, "tags": [TANK]}
    extra = "opc.tcp://127.0.0.1:4850/uptimehmi"
    other = {**TANK, "id": "ua_other", "endpoint": extra}
    multi = parse_source({"endpoint": endpoint, "endpoints": [extra], "tags": [TANK, other]})
    assert multi["endpoints"] == [extra]
    assert multi["tags"][1]["endpoint"] == extra
    with pytest.raises(ValueError, match="not listed"):
        parse_source({"endpoint": endpoint, "tags": [other]})


def test_one_link_reads_two_farm_endpoints(tmp_path, loop, monkeypatch):
    from simulators.opcua.farm import Farm, mapping

    farm = loop.run(Farm(2, None, 2).start())
    try:
        endpoints = farm.endpoints
        monkeypatch.setattr(session_module, "DEMO_ENDPOINTS", (*DEMO_ENDPOINTS, *endpoints))
        link = OpcLink(endpoints, tmp_path / "client")
        source = {
            "endpoint": endpoints[0],
            "endpoints": [endpoints[1]],
            "tags": [mapping(0, 0, endpoints[0]), mapping(1, 0, endpoints[1])],
        }

        async def ticking():
            while True:
                link.tick()
                await asyncio.sleep(0.05)

        ticker = loop.call(lambda: asyncio.get_running_loop().create_task(ticking()))
        try:
            loop.call(lambda: link.connect(source))
            wait_for(
                lambda: equal(link.status["state"], "online", link.status["message"]), timeout=20
            )
            wait_for(lambda: equal(set(link.values), {"ua_f0_0", "ua_f1_0"}))
            assert isinstance(link.values["ua_f0_0"], float)
            assert isinstance(link.values["ua_f1_0"], float)
            assert len(link._others) == 1
        finally:
            loop.call(ticker.cancel)
            loop.run(link.shut_down())
    finally:
        loop.run(farm.stop())
