"""A client PC that runs the sequences of a project."""

import httpx
import pytest

from station.client.logger import LinkError, LoggerService
from station.core import wire
from station.opc.mapping import DEMO_ENDPOINT
from station.sequences.host import SequenceHost
from station.sequences.host_auth import OFFLINE_AUTH_MS
from tests.station.conftest import (
    equal,
    wait_for,
)
from tests.station.sequence_setup import (
    HOLD,
    MAPPINGS,
    Switch,
    journal_rows,
    online_link,
    pair_pc,
    served_project,
)


@pytest.fixture
def plant(tmp_path):
    yield from served_project(tmp_path)


def test_host_handshake_moves_runs_between_machines_and_never_runs_twice(plant):
    host, loop, tmp = plant
    eng, op, viewer = host.login("eng"), host.login("op"), host.login("viewer")
    link = online_link()
    pc = pair_pc(host, loop, tmp / "client", Switch(host.origin), link)

    def sync(target=pc):
        loop.run(target.sync_once())

    def start(grant):
        return loop.run(pc.start_run("north", grant))

    host.publish(eng, opc={"endpoint": DEMO_ENDPOINT, "tags": MAPPINGS}, program=HOLD)
    assert host.assign(op, "pc-1").status_code == 403
    assert host.assign(eng, "unknown-pc").status_code == 400
    assert [client["name"] for client in host.status(viewer)["clients"]] == ["Line PC"]

    # Server → PC: immediate; the server station refuses runs from now on.
    moved = host.assign(eng, "pc-1")
    assert moved.status_code == 200 and moved.json()["host"] == "pc-1"
    refused = host.start(op)
    assert refused.status_code == 400 and "run on Line PC" in refused.json()
    grant = host.grant(op, "pc-1").json()["token"]
    assert host.grant(viewer, "pc-1").status_code == 403
    with pytest.raises(ValueError, match="not the sequence host"):
        start(grant)
    sync()
    assert loop.call(lambda: pc.status("north"))["host"] is True
    with pytest.raises(LinkError, match="Run access ended"):
        start("not-a-grant")
    start(grant)
    loop.call(pc.tick)
    wait_for(lambda: equal(link.writes, [("ua_setpoint", 30)]))
    loop.call(pc.tick)
    sync()
    status = host.status(viewer)
    assert status["online"] and status["run"]["status"] == "running" and status["run"]["step"] == 2

    # PC → server while a run is active: pending until the PC is idle; nobody starts meanwhile.
    pending = host.assign(eng, "server").json()
    assert (pending["host"], pending["pending"]) == ("pc-1", "server")
    assert "run on Line PC" in host.start(op).json()
    sync()
    assert loop.call(lambda: pc.status("north"))["releasing"] is True
    with pytest.raises(ValueError, match="moving to another machine"):
        start(grant)
    sync()
    assert host.status(viewer)["host"] == "pc-1"

    # Stop from any panel is relayed by the server; then the PC releases.
    assert host.post("/api/sequence-hosts/north/stop", {}, viewer).status_code == 403
    assert host.post("/api/sequence-hosts/north/stop", {}, op).status_code == 202
    sync()
    assert pc.hosted["north"].runner.state["status"] == "stopped"
    sync()
    assert "north" not in pc.hosted
    after = host.status(viewer)
    assert (after["host"], after["pending"]) == ("server", None)
    wait_for(lambda: equal("Connect OPC UA first" in host.start(op).text, True), timeout=10)
    with pytest.raises(ValueError, match="not the sequence host"):
        start(grant)

    # PC → PC is the same handshake; the new PC runs only after the old one released.
    other = pair_pc(
        host, loop, tmp / "other", Switch(host.origin), online_link(), client="pc-2", name="Bay PC"
    )
    assert host.assign(eng, "pc-1").status_code == 200
    sync()
    assert host.assign(eng, "pc-2").json()["pending"] == "pc-2"
    sync(other)
    assert "north" not in other.hosted
    sync()
    sync()
    sync(other)
    assert "north" in other.hosted and "north" not in pc.hosted
    assert host.status(viewer)["host"] == "pc-2"

    # A pending move cancelled before the release: the PC keeps hosting.
    assert host.assign(eng, "server").json()["pending"] == "server"
    sync(other)
    assert loop.call(lambda: other.status("north"))["releasing"] is True
    assert host.assign(eng, "pc-2").json()["pending"] is None
    sync(other)
    sync(other)
    assert loop.call(lambda: other.status("north"))["releasing"] is False
    assert host.status(viewer)["host"] == "pc-2"

    actions = [action for _, action, _ in journal_rows(tmp / "projects")]
    for expected in (
        "Assigned sequence host",
        "Requested sequence host change",
        "Released sequence host",
        "Cancelled sequence host change",
    ):
        assert expected in actions


def test_offline_host_keeps_running_pending_waits_and_cached_authorisation_expires(plant):
    host, loop, tmp = plant
    eng, op, viewer = host.login("eng"), host.login("op"), host.login("viewer")
    link = online_link()
    switch = Switch(host.origin)
    pc = pair_pc(host, loop, tmp / "client", switch, link)
    host.publish(eng, opc={"endpoint": DEMO_ENDPOINT, "tags": MAPPINGS}, program=HOLD)
    assert host.assign(eng, "pc-1").status_code == 200
    loop.run(pc.sync_once())
    never_checked = host.grant(op, "pc-1").json()["token"]
    grant = host.grant(op, "pc-1").json()["token"]
    assert loop.run(pc.authorise("north", grant))["offline"] is False

    switch.offline = True
    assert loop.run(pc.sync_once()) == 5.0 and pc.server["state"] == "offline"
    with pytest.raises(LinkError, match="never confirmed"):
        loop.run(pc.start_run("north", never_checked))
    assert loop.run(pc.start_run("north", grant))["run"]["status"] == "running"
    loop.call(pc.tick)
    wait_for(lambda: equal(link.writes, [("ua_setpoint", 30)]))

    # The engineer moves the host while the PC is offline: stored as pending, nobody else runs.
    status = host.assign(eng, "server").json()
    assert (status["host"], status["pending"]) == ("pc-1", "server")
    wait_for(lambda: equal(host.status(viewer)["online"], False), timeout=8)
    assert "run on Line PC" in host.start(op).json()
    assert host.post("/api/sequence-hosts/north/stop", {}, op).status_code == 409

    # Offline, stopping accepts any cached sign-in; a new start after the cache expired is refused.
    pc.state["auth"] = {
        key: {**value, "verified": wire.now() - OFFLINE_AUTH_MS}
        for key, value in pc.state["auth"].items()
    }
    asked = switch.asked
    loop.run(pc.stop_run("north", grant))
    assert switch.asked == asked, "a stop does not wait for the server"
    with pytest.raises(LinkError, match="never confirmed"):
        loop.run(pc.stop_run("north", never_checked))
    with pytest.raises(LinkError, match="expired"):
        loop.run(pc.start_run("north", grant))

    # Back online: the PC sees the pending move, confirms it is idle and releases.
    switch.offline = False
    loop.run(pc.sync_once())
    assert host.status(viewer)["host"] == "pc-1"
    loop.run(pc.sync_once())
    assert "north" not in pc.hosted
    assert host.status(viewer)["host"] == "server"

    # A grant the server no longer honours is dropped from the cache at once.
    assert host.assign(eng, "pc-1").status_code == 200
    loop.run(pc.sync_once())
    assert loop.run(pc.authorise("north", grant))["offline"] is False
    assert (
        host.http.delete("/api/accounts/op", headers={"cookie": host.login("admin")}).status_code
        == 200
    )
    with pytest.raises(LinkError, match="no longer has access"):
        loop.run(pc.authorise("north", grant))
    switch.offline = True
    with pytest.raises(LinkError, match="never confirmed"):
        loop.run(pc.start_run("north", grant))


def test_panels_cannot_write_plc_tags_while_the_host_pc_runs_or_is_unconfirmed(plant):
    host, loop, tmp = plant
    eng, op = host.login("eng"), host.login("op")
    link = online_link()
    switch = Switch(host.origin)
    pc = pair_pc(host, loop, tmp / "client", switch, link)
    host.publish(eng, opc={"endpoint": DEMO_ENDPOINT, "tags": MAPPINGS}, program=HOLD)

    def manual():
        return host.command(
            op, {"kind": "write", "id": "ua_command", "value": True, "expected": False}
        ).json()

    def plc_lock():
        feed = host.events("/projects/north/api/stream", op)
        try:
            return feed.read("feed")["plcLock"]
        finally:
            feed.close()

    # The server hosts: its station is not connected to the PLC, which is the only reason here.
    assert "not connected" in manual() and plc_lock() == ""
    assert host.assign(eng, "pc-1").status_code == 200
    assert "Line PC runs this project's sequences and has not confirmed it is idle" in manual()
    loop.run(
        pc.sync_once()
    )  # the PC learns it hosts the project; its next sync reports the run state
    assert "has not confirmed it is idle" in manual()
    loop.run(pc.sync_once())
    assert "not connected" in manual() and plc_lock() == ""

    grant = host.grant(op, "pc-1").json()["token"]
    loop.run(pc.start_run("north", grant))
    loop.run(pc.sync_once())
    running = "A sequence is running on Line PC; manual PLC writes are blocked until it stops"
    assert running in manual() and plc_lock() == running

    # Stop still works from the panel while writes are blocked; the PC's idle report lifts the block.
    assert host.post("/api/sequence-hosts/north/stop", {}, op).status_code == 202
    loop.run(pc.sync_once())
    assert pc.hosted["north"].runner.state["status"] == "stopped"
    loop.run(pc.sync_once())
    assert "not connected" in manual()

    # The PC goes silent after reporting idle: once that report expires, writes are blocked again.
    switch.offline = True
    wait_for(lambda: equal("has not confirmed it is idle" in manual(), True), timeout=10)
    assert "offline or not reporting" in plc_lock()
    switch.offline = False
    loop.run(pc.sync_once())
    assert "not connected" in manual()

    rejected = [
        detail
        for _, action, detail in journal_rows(tmp / "projects")
        if action == "PLC write rejected"
    ]
    assert any(detail.endswith(running) for detail in rejected)
    assert any("has not confirmed it is idle" in detail for detail in rejected)


def test_loopback_actions_need_the_launch_token_and_an_operator_grant(plant):
    host, _, tmp = plant
    eng, op = host.login("eng"), host.login("op")
    link = online_link()
    logger = LoggerService(tmp / "client", host.origin)
    pc = SequenceHost(
        tmp / "client", host.origin, logger.client, opc=lambda endpoints: link, name="Line PC"
    )
    logger.sequences = pc
    port = logger.start()
    pc.start()
    base = f"http://127.0.0.1:{port}"
    good = {"authorization": f"Bearer {logger.token}", "origin": host.origin}
    try:

        def call(method, path, body=None, headers=good):
            return httpx.request(
                method, f"{base}{path}?project=north", json=body, headers=headers, timeout=20
            )

        status = call("GET", "/sequences/status").json()
        assert (status["paired"], status["assigned"], status["client"]) == (
            False,
            False,
            logger.client,
        )
        assert call("GET", "/sequences/status", headers={"origin": host.origin}).status_code == 401
        token = host.post(
            "/api/sequence-hosts/clients", {"client": logger.client, "name": "Line PC"}, eng
        )
        assert call("PUT", "/sequences/pair", {"token": "x" * 30}).status_code == 403
        assert call("PUT", "/sequences/pair", {"token": token.json()["token"]}).status_code == 200
        host.publish(eng, opc={"endpoint": DEMO_ENDPOINT, "tags": MAPPINGS}, program=HOLD)
        assert host.assign(eng, logger.client).status_code == 200
        wait_for(lambda: equal(call("GET", "/sequences/status").json()["host"], True), timeout=10)
        preflight = httpx.options(
            f"{base}/sequences/start?project=north",
            headers={"origin": host.origin, "access-control-request-method": "POST"},
        )
        assert "POST" in preflight.headers["access-control-allow-methods"]
        assert call("POST", "/sequences/start", {"grant": ""}).status_code == 403
        grant = host.grant(op, logger.client).json()["token"]
        started = call("POST", "/sequences/start", {"grant": grant})
        assert started.status_code == 200, started.text
        assert started.json()["run"]["status"] == "running"
        assert call("POST", "/sequences/start", {"grant": grant}).status_code == 409
        wait_for(lambda: equal((host.status(op)["run"] or {}).get("status"), "running"), timeout=10)
        assert (
            call("POST", "/sequences/stop", {"grant": grant}).json()["run"]["status"] == "stopped"
        )
        assert call("POST", "/sequences/stop", {"grant": grant}).status_code == 409
    finally:
        pc.stop()
        logger.stop()
