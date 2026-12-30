"""Writes over a real secured OPC UA connection."""

import asyncio
import shutil

import pytest
from asyncua import ua

from simulators.opcua.server import DemoServer
from station.core import wire
from station.opc import OpcLink, WriteFailed, approved_endpoints
from station.opc.mapping import DEMO_ENDPOINT
from station.runtime.app import create_station_app
from tests.station.conftest import (
    Loop,
    equal,
    serve,
    spare_port,
    wait_for,
)
from tests.station.plc_tags import COMMAND, SETPOINT, TANK


def test_end_to_end_secure_write_read_back_bad_status_and_audit(tmp_path):
    demo_loop = Loop()
    demo = demo_loop.run(DemoServer(spare_port(), tmp_path, secure=True).start())
    client_root = tmp_path / "client"
    opc = OpcLink(approved_endpoints(demo.endpoint), client_root)
    try:
        with serve(create_station_app(":memory:", opc=opc)) as host:

            def command(body):
                return host.post("/api/command", body)

            feed = host.events("/api/stream")
            initial = feed.read("config")
            running = {
                **COMMAND,
                "id": "ua_running",
                "node": "ns=1;s=HeatPumpRunning",
                "writable": False,
            }
            tags = [SETPOINT, COMMAND, {**TANK, "writable": True}, running]
            project = {**initial["project"], "opc": {"endpoint": demo.endpoint, "tags": tags}}
            assert (
                command(
                    {"kind": "save", "revision": initial["revision"], "project": project}
                ).status_code
                == 200
            )
            revision = feed.read(
                "config", lambda c: c["project"]["opc"]["endpoint"] == demo.endpoint
            )["revision"]

            # Disconnected: rejected and audited, nothing reaches the server.
            response = command(
                {"kind": "write", "id": "ua_setpoint", "value": 60, "expected": 50.0}
            )
            assert response.status_code == 400 and "not connected" in response.text

            connect = {"kind": "opc", "revision": revision, "connect": True}
            assert command(connect).status_code == 200
            wait_for(lambda: equal(opc.status["state"], "retrying"), timeout=15)
            assert command({**connect, "connect": False}).status_code == 200
            wait_for(lambda: equal(opc._pending, None))
            (client_root / "trusted" / "certs").mkdir(parents=True, exist_ok=True)
            shutil.copy(demo.server_der, client_root / "trusted" / "certs" / "demo.der")
            shutil.copy(
                client_root / "own" / "certs" / "client_certificate.der",
                demo.trusted / "station.der",
            )
            assert command(connect).status_code == 200
            live = feed.read(
                "feed",
                lambda f: (
                    f["values"].get("ua_setpoint") == 50.0
                    and f["values"].get("ua_command") is True
                    and "ua_tank" in f["values"]
                ),
            )

            response = command(
                {"kind": "write", "id": "ua_setpoint", "value": 62.5, "expected": 50.0}
            )
            assert response.status_code == 200, response.text
            assert opc.values["ua_setpoint"] == 62.5
            assert opc._types["ns=1;s=TempSetpoint"] == ua.VariantType.Double
            assert feed.read("feed", lambda f: f["values"].get("ua_setpoint") == 62.5)

            assert (
                command(
                    {"kind": "write", "id": "ua_command", "value": False, "expected": True}
                ).status_code
                == 200
            )
            wait_for(lambda: equal(opc.values.get("ua_running"), False), timeout=5)

            response = command(
                {"kind": "write", "id": "ua_running", "value": True, "expected": False}
            )
            assert response.status_code == 400 and "read-only" in response.text

            response = command(
                {"kind": "write", "id": "ua_setpoint", "value": 150, "expected": 62.5}
            )
            assert response.status_code == 400 and "between 0 and 100" in response.text

            tank = opc.values["ua_tank"]
            response = command({"kind": "write", "id": "ua_tank", "value": 1, "expected": tank})
            assert response.status_code == 400 and "BadNotWritable" in response.text
            assert live["opc"]["state"] == "online"

            events = feed.read(
                "events",
                lambda e: any(
                    entry["action"].startswith("PLC write failed") for entry in e["entries"]
                ),
            )
            actions = [
                (e["action"], e["detail"])
                for e in reversed(events["entries"])
                if e["action"].startswith("PLC write")
            ]
            assert [action for action, _ in actions] == [
                "PLC write rejected",
                "PLC write",
                "PLC write",
                "PLC write rejected",
                "PLC write rejected",
                "PLC write failed: BadNotWritable",
            ]
            assert (
                actions[1][1]
                == "Setpoint (ua_setpoint · ns=1;s=TempSetpoint): 50 → 62.5 · PLC reads 62.5"
            )
            assert actions[2][1].startswith(
                "Heat pump enable (ua_command · ns=1;s=HeatPumpEnable): true → false"
            )
            assert "ns=1;s=TankTemp" in actions[5][1]
            feed.close()
    finally:
        demo_loop.run(demo.stop())
        demo_loop.close()


def test_a_stalled_plc_write_times_out_without_blocking(tmp_path, loop):
    link = OpcLink([DEMO_ENDPOINT], tmp_path)
    link._source = {"endpoint": DEMO_ENDPOINT, "tags": [SETPOINT]}
    link._health = {"state": "online", "message": "Connected", "lastRead": wire.now(), "faults": {}}
    link.write_timeout = 0.2

    class Stalled:
        def get_node(self, _):
            return self

        async def read_data_type_as_variant_type(self):
            await asyncio.sleep(5)

    link._client = Stalled()  # type: ignore[assignment]
    with pytest.raises(WriteFailed, match=r"No reply within 0\.2 s"):
        loop.run(link.write("ua_setpoint", 10))
    link._client = None
