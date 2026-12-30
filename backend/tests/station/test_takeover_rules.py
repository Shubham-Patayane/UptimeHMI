"""The rules by which a PLC gives control to the client PC or the server."""

import asyncio
from types import SimpleNamespace
from typing import Any

import pytest

from simulators.plcs.heating import Heating
from station.core.project import DEMO_PROJECT, parse_project
from station.core.wire import InputError
from station.sequences import hosted as hosted_module
from station.sequences.control import CLIENT, Lease, parse_takeover, program_digest
from station.sequences.hosted import Hosted
from station.sequences.takeover import Takeover
from tests.station.plant_pcs import CYCLE
from tests.station.plc_tags import SETPOINT, TANK
from tests.station.takeover_setup import CONTROL, TAKEOVER


def test_takeover_needs_four_numeric_tags_on_one_plc():
    tags = [SETPOINT, TANK, *CONTROL]
    assert parse_takeover(None, tags) is None
    assert parse_takeover({**TAKEOVER, "extra": 1}, tags) == TAKEOVER
    for changed, reason in (
        ({"owner": "ua_gone"}, "who is in control"),
        ({"step": None}, "running step"),
        ({"clientBeat": "ua_tank"}, "must allow writes"),
        ({"clientBeat": "ua_server_beat"}, "four different"),
        ({"resume": "maybe"}, "interrupted sequence"),
        ({"handBack": "maybe"}, "gets control back"),
    ):
        with pytest.raises(InputError, match=reason):
            parse_takeover({**TAKEOVER, **changed}, tags)
    elsewhere = [*tags[:-1], {**CONTROL[-1], "endpoint": "opc.tcp://10.0.0.9:4840"}]
    with pytest.raises(InputError, match="same PLC"):
        parse_takeover(TAKEOVER, elsewhere)


def test_nothing_else_may_be_set_up_to_write_the_control_tags():
    def project(**changes):
        source = {**DEMO_PROJECT["opc"], "tags": [SETPOINT, *CONTROL]}
        return parse_project({**DEMO_PROJECT, "opc": source, "takeover": TAKEOVER, **changes})

    assert project()["takeover"] == TAKEOVER
    beat = {"kind": "write", "tag": "ua_client_beat", "value": 1}
    write = {"kind": "write", "tag": "ua_step", "expression": "1"}
    script = {
        "id": "s1",
        "name": "S",
        "enabled": False,
        "trigger": {"kind": "interval", "seconds": 5},
        "condition": "",
        "actions": [{"kind": "if", "expression": "true", "do": [write], "else": []}],
    }
    for changes in (
        {"program": {"name": "P", "steps": [beat]}},
        {"recipes": [{"name": "R", "values": {"ua_server_beat": 3}}]},
        {"scripts": [script]},
    ):
        with pytest.raises(InputError, match="reserved for server takeover"):
            project(**changes)


def test_the_plc_gives_control_to_one_side_and_takes_it_back_after_silence():
    plc = Heating(1)

    def run(seconds, **beating):
        for _ in range(round(seconds / 0.5)):
            for name in beating:
                plc.values[name] = plc.values[name] % 30_000 + 1
            plc.step(0.5)
        return plc.values["HmiOwner"]

    server, client = {"HmiServerBeat": 1}, {"HmiClientBeat": 1}
    plc.values["HmiClientBeat"] = 7
    plc._beats[2] = 7
    assert run(6) == 0, "an old number is no heartbeat"
    assert run(1.5, **client) == 2
    assert run(20, **client, **server) == 2, "the server cannot push the client out"
    assert run(4, **server) == 2, "a short silence changes nothing"
    assert run(3, **server) == 1
    assert run(20, **client, **server) == 1, "nor can a returning client push the server out"
    plc.values["HmiServerBeat"] = 0
    assert run(1.5, **client) == 2, "letting go hands over at once"


def _after_a_loss(status: str, step: int, resume: str = "auto") -> dict[str, Any] | None:
    """What the server offers when the PLC holds `step` and the PC last reported `status`."""
    project = {"program": CYCLE, "takeover": {**TAKEOVER, "resume": resume}}
    takeover = Takeover(SimpleNamespace(project=project, sequence_host="Line PC", client_side=None))
    report = {"status": status, "program": program_digest(CYCLE), "by": "Ann", "role": "operator"}
    takeover.client_report({**report, "age": 500, "repeats": {}}, 5000)
    return takeover._interrupted(step)


def test_the_step_on_the_plc_decides_whether_a_sequence_was_interrupted():
    assert _after_a_loss("running", 0) is None, "the PC let go of its run"
    assert _after_a_loss("running", 3)["auto"]
    # The PC died so soon after a new start that its last report is still of the run before.
    for status in ("stopped", "completed"):
        offer = _after_a_loss(status, 1)
        assert offer["possible"] and "had ended" in offer["note"]
        assert not offer["auto"], "it may also have died while ending: a person decides"


class _Plc:
    """Just enough of a PLC connection for a heartbeat."""

    def __init__(self, stores_step: bool) -> None:
        self.status = {"state": "online", "faults": {}}
        self.values = {"ua_owner": CLIENT, "ua_step": 0}
        self._stores_step = stores_step

    async def write(self, tag: str, value: Any) -> None:
        await asyncio.sleep(0)
        if tag == "ua_step" and not self._stores_step:
            raise InputError("Refused")
        self.values[tag] = value

    async def read(self, tag: str) -> Any:
        await asyncio.sleep(0)
        return self.values[tag]


def test_nothing_runs_before_the_plc_holds_the_step(monkeypatch):
    monkeypatch.setattr(hosted_module, "START_SECONDS", 0.3)
    opc = {"tags": [SETPOINT, TANK, *CONTROL]}
    cache = {"releasing": False, "program": CYCLE, "approved": True, "opc": opc}

    async def start(stores_step: bool) -> tuple[Hosted, _Plc]:
        hosted = Hosted("line", {**cache, "takeover": TAKEOVER}, SimpleNamespace(), None)
        hosted.opc = plc = _Plc(stores_step)
        hosted.lease = Lease(CLIENT)
        hosted.keep_control()
        await asyncio.sleep(0.05)
        hosted.starting = True
        await hosted.announce_start()
        return hosted, plc

    hosted, plc = asyncio.run(start(True))
    assert plc.values["ua_step"] == 1 and not hosted.runner.running
    with pytest.raises(InputError, match="Nothing was started"):
        asyncio.run(start(False))
