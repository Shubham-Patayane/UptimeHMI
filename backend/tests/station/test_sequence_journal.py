"""What a client PC logged reaches the activity log of the server."""

import httpx
import pytest

from station.opc import WriteFailed
from station.opc.mapping import DEMO_ENDPOINT
from station.sequences.host_link import HostLink
from station.sequences.host_reports import parse_entries
from tests.station.sequence_setup import (
    HOLD,
    MAPPINGS,
    Switch,
    journal_rows,
    online_link,
    pair_pc,
    program,
    served_project,
    write,
)


@pytest.fixture
def plant(tmp_path):
    yield from served_project(tmp_path)


def test_host_journal_reaches_the_activity_log_in_order_once(plant):
    host, loop, tmp = plant
    eng, op = host.login("eng"), host.login("op")
    link = online_link()
    switch = Switch(host.origin)
    pc = pair_pc(host, loop, tmp / "client", switch, link)
    host.publish(
        eng,
        opc={"endpoint": DEMO_ENDPOINT, "tags": MAPPINGS},
        program=program(write("ua_setpoint", 30), write("ua_setpoint", 100), name="Pulse"),
    )
    assert host.assign(eng, "pc-1").status_code == 200
    loop.run(pc.sync_once())
    grant = host.grant(op, "pc-1").json()["token"]
    loop.run(pc.authorise("north", grant))
    switch.offline = True
    loop.run(pc.start_run("north", grant))
    for _ in range(6):
        loop.call(pc.tick)
    assert pc.hosted["north"].runner.state["status"] == "completed"
    link.failure = WriteFailed("BadOutOfRange")
    loop.run(pc.start_run("north", grant))
    for _ in range(3):
        loop.call(pc.tick)
    assert pc.hosted["north"].runner.state["message"] == "Step 1: PLC write failed: BadOutOfRange"

    # Offline: entries wait on this PC and uploads back off.
    loop.run(pc.upload_once())
    assert pc.journal.pending("north") == 8
    assert pc._sync._upload_delay == 2.0
    switch.offline = False
    pc._sync._upload_at = 0
    loop.run(pc.upload_once())
    assert pc.journal.pending("north") == 0

    hosted = [
        (actor, action, detail)
        for actor, action, detail in journal_rows(tmp / "projects")
        if detail.endswith("· host Line PC")
    ]
    assert [(actor, action) for actor, action, _ in hosted] == [
        ("Line PC", "Became sequence host"),
        ("op", "Started sequence"),
        ("op", "PLC write"),
        ("op", "PLC write"),
        ("op", "Sequence ended"),
        ("op", "Started sequence"),
        ("op", "PLC write failed: BadOutOfRange"),
        ("op", "Sequence ended"),
    ]
    assert hosted[1][2] == "Pulse · authorised offline · host Line PC"
    assert hosted[2][2].startswith(
        "Sequence Pulse · Setpoint (ua_setpoint · ns=1;s=TempSetpoint) → 30"
    )

    # A retried batch whose acknowledgement was lost adds nothing twice.
    before = len(journal_rows(tmp / "projects"))
    retry = HostLink(host.origin, True, pc.state["token"])
    ack = loop.run(
        retry.journal(
            "north", [{"seq": 1, "at": 1, "actor": "op", "action": "Again", "detail": "x"}]
        )
    )
    loop.run(retry.close())
    assert ack == 8 and len(journal_rows(tmp / "projects")) == before
    with pytest.raises(ValueError):
        parse_entries(
            {
                "entries": [
                    {"seq": 2, "at": 1, "actor": "a", "action": "b", "detail": "c"},
                    {"seq": 2, "at": 1, "actor": "a", "action": "b", "detail": "c"},
                ]
            }
        )
    unpaired = httpx.post(
        f"{host.origin}/api/sequence-host/north/journal",
        json={"entries": []},
        headers={"origin": host.origin, "authorization": "Bearer wrong"},
    )
    assert unpaired.status_code == 401


def test_host_journal_upload_is_refused_for_another_project(plant):
    host, loop, tmp = plant
    admin = host.login("admin")
    created = host.post(
        "/api/projects", {"action": "create", "id": "south", "name": "South"}, admin
    )
    assert created.status_code == 200, created.text
    eng = host.login("eng")
    pc = pair_pc(host, loop, tmp / "client", Switch(host.origin), online_link())
    host.publish(eng, opc={"endpoint": DEMO_ENDPOINT, "tags": MAPPINGS}, program=HOLD)
    assert host.assign(eng, "pc-1").status_code == 200
    before = journal_rows(tmp / "projects", "south")
    refused = httpx.post(
        f"{host.origin}/api/sequence-host/south/journal",
        json={"entries": [{"seq": 1, "at": 1, "actor": "op", "action": "Hijack", "detail": "x"}]},
        headers={"origin": host.origin, "authorization": f"Bearer {pc.state['token']}"},
    )
    assert refused.status_code == 403
    assert journal_rows(tmp / "projects", "south") == before
