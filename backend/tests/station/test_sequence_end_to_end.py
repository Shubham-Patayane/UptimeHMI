"""A client PC runs a PLC sequence over its own secured connection."""

import contextlib
import json
import shutil

from simulators.opcua.server import DemoServer
from station.opc import OpcLink
from station.opc.mapping import DEMO_ENDPOINT
from station.sequences.host import SequenceHost
from tests.station.conftest import (
    Loop,
    equal,
    spare_port,
    wait_for,
)
from tests.station.plc_tags import COMMAND, SETPOINT
from tests.station.sequence_setup import (
    Host,
    journal_rows,
    program,
    wait,
    write,
)


def test_the_opc_trust_store_is_per_pc_not_per_project(tmp_path):
    pc = SequenceHost(tmp_path, "https://10.0.0.5:4188", "pc-1")
    try:
        link = pc._opc_factory([DEMO_ENDPOINT])
        assert isinstance(link, OpcLink) and link._root == (tmp_path / "opc-client").resolve()
    finally:
        pc.journal.close()


def _trust(demo, root, name):
    """What an administrator does once: exchange certificates between the PLC and this machine."""
    own = root / "own" / "certs" / "client_certificate.der"
    wait_for(lambda: equal(own.is_file(), True), timeout=15)
    (root / "trusted" / "certs").mkdir(parents=True, exist_ok=True)
    shutil.copy(demo.server_der, root / "trusted" / "certs" / "plc.der")
    shutil.copy(own, demo.trusted / f"{name}.der")


def test_end_to_end_client_pc_runs_a_plc_sequence_with_its_own_session(tmp_path):
    demo_loop = Loop()
    demo = demo_loop.run(DemoServer(spare_port(), tmp_path / "plc", secure=True).start())
    host = Host(tmp_path / "projects", endpoints=json.dumps({"north": demo.endpoint}))
    client_folder = tmp_path / "client"
    pc = SequenceHost(client_folder, host.origin, "pc-1", name="Line PC")
    try:
        admin, eng, op = host.login("admin"), host.login("eng"), host.login("op")
        created = host.post(
            "/api/projects", {"action": "create", "id": "north", "name": "North"}, admin
        )
        assert created.status_code == 200
        running = {
            **COMMAND,
            "id": "ua_running",
            "node": "ns=1;s=HeatPumpRunning",
            "label": "Heat pump running",
            "writable": False,
        }
        hold = program(write("ua_command", False), wait(60), name="Hold")
        host.publish(
            eng, opc={"endpoint": demo.endpoint, "tags": [SETPOINT, COMMAND, running]}, program=hold
        )

        # A run on the server station blocks moving the host until it is stopped.
        revision = host.config(eng)["revision"]
        connect = {"kind": "opc", "revision": revision, "connect": True}
        assert host.command(eng, connect).status_code == 200
        _trust(demo, tmp_path / "projects" / "north" / "opc-client", "server")
        assert host.command(eng, {**connect, "connect": False}).status_code == 200
        wait_for(lambda: equal(host.command(eng, connect).status_code, 200), timeout=10)
        wait_for(lambda: equal(host.start(op).status_code, 200), timeout=30, interval=0.5)
        token = host.post(
            "/api/sequence-hosts/clients", {"client": "pc-1", "name": "Line PC"}, eng
        ).json()["token"]
        moving = host.assign(eng, "pc-1")
        assert moving.status_code == 409 and "Stop the sequence" in moving.json()
        assert host.status(op)["host"] == "server"
        assert host.command(op, {"kind": "stop"}).status_code == 200
        assert host.assign(eng, "pc-1").status_code == 200

        # The PC keeps its own session with its own certificate, which the PLC must trust.
        pc.start()
        pc.call(pc.pair(token))
        wait_for(lambda: equal("north" in pc.hosted, True), timeout=10)
        _trust(demo, client_folder / "opc-client", "line-pc")
        wait_for(lambda: equal(pc.call(pc.describe("north"))["opc"]["state"], "online"), timeout=30)

        pc.call(pc.start_run("north", host.grant(op, "pc-1").json()["token"]))
        wait_for(lambda: equal(pc.hosted["north"].opc.values.get("ua_running"), False), timeout=10)
        wait_for(lambda: equal((host.status(op)["run"] or {}).get("step"), 2), timeout=10)
        assert "run on Line PC" in host.start(op).json()

        # The PLC goes away mid-run: the run fails and stops stepping.
        demo_loop.run(demo.stop())
        wait_for(lambda: equal(pc.hosted["north"].runner.state["status"], "failed"), timeout=20)
        assert "PLC disconnected" in pc.hosted["north"].runner.state["message"]
        wait_for(lambda: equal(pc.journal.pending("north"), 0), timeout=15)
        hosted = [
            (actor, action)
            for actor, action, detail in journal_rows(tmp_path / "projects")
            if detail.endswith("· host Line PC")
        ]
        assert ("op", "PLC write") in hosted and hosted[-1] == ("op", "Sequence ended")
    finally:
        pc.stop()
        host.close()
        with contextlib.suppress(Exception):
            demo_loop.run(demo.stop())
        demo_loop.close()
