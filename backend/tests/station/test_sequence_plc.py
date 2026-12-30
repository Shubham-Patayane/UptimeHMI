"""Sequences that write to a PLC."""

import pytest

from station.opc import WriteFailed
from station.opc.mapping import empty_source
from station.runtime.station import Station
from station.sequences.program import NO_SIMULATOR, parse_program
from tests.station.conftest import (
    ENGINEER,
    OPERATOR,
)
from tests.station.plc_tags import FakeLink
from tests.station.sequence_setup import MAPPINGS, READINGS, online_link, program, wait, write


def test_programs_write_only_writable_plc_tags_and_read_any_mapped_tag():
    until = {"kind": "until", "tag": "ua_tank", "op": ">=", "value": 2, "timeout": 5}
    valid = program(
        write("ua_setpoint", 55.5),
        write("ua_command", False),
        until,
        write("speed", 40),
        {"kind": "jump", "tag": "ua_command", "op": "==", "value": True, "to": 1},
    )
    assert parse_program(valid, MAPPINGS) == valid
    for step, reason in (
        (write("ua_tank", 1), "read-only"),
        (write("ua_setpoint", 101), "between 0 and 100"),
        (write("ua_setpoint", True), "Expected number"),
        (write("ua_setpoint", float("nan")), "Expected number"),
        (write("ua_command", 1), "Expected boolean"),
        (write("ua_unknown", 1), "read-only"),
        ({**until, "value": 101}, "between 0 and 100"),
        ({**until, "tag": "ua_command"}, "equality"),
    ):
        with pytest.raises(ValueError, match=reason):
            parse_program(program(step), MAPPINGS)
    # Without the mapping (e.g. after it was removed) a PLC step is invalid.
    with pytest.raises(ValueError, match="read-only"):
        parse_program(program(write("ua_setpoint", 1)))
    # A client PC has no simulator: simulator writes and conditions are refused, PLC steps stay valid.
    plc_only = program(write("ua_setpoint", 1), until)
    assert parse_program(plc_only, MAPPINGS, simulator=False) == plc_only
    for step in (write("speed", 40), {**until, "tag": "level", "value": 50}):
        with pytest.raises(ValueError, match=NO_SIMULATOR):
            parse_program(program(write("ua_setpoint", 1), step), MAPPINGS, simulator=False)


def _station(link):
    station = Station(":memory:", link)
    project = {
        **station.project,
        "opc": {**empty_source(), "tags": MAPPINGS},
        "program": program(
            write("ua_setpoint", 30), wait(1), write("speed", 20), write("ua_setpoint", 60)
        ),
    }
    station.command(
        ENGINEER, {"kind": "save", "revision": station.config["revision"], "project": project}
    )
    return station


def _actions(station, prefix=""):
    return [
        (e["actor"], e["action"], e["detail"])
        for e in reversed(station.journal.entries())
        if e["action"].startswith(prefix)
    ]


def test_sequence_plc_writes_are_audited_and_a_failed_write_stops_the_run(loop):
    link = FakeLink()
    station = loop.call(lambda: _station(link))
    try:
        link.simulated = {**link.simulated, "state": "off"}
        with pytest.raises(ValueError, match="Connect OPC UA first"):
            station.command(OPERATOR, {"kind": "start", "revision": station.config["revision"]})
        link.simulated = {**link.simulated, "state": "online"}
        link.sample = dict(READINGS)
        station.command(OPERATOR, {"kind": "start", "revision": station.config["revision"]})
        for _ in range(10):
            loop.call(station.tick)
        assert station.runner.state["status"] == "completed"
        assert link.writes == [("ua_setpoint", 30), ("ua_setpoint", 60)]
        writes = _actions(station, "PLC write")
        assert [(actor, action) for actor, action, _ in writes] == [
            (OPERATOR["name"], "PLC write")
        ] * 2
        assert (
            writes[0][2]
            == "Sequence Fill · Setpoint (ua_setpoint · ns=1;s=TempSetpoint) → 30 · PLC reads 30"
        )

        link.failure = WriteFailed("BadUserAccessDenied")
        station.command(OPERATOR, {"kind": "start", "revision": station.config["revision"]})
        station.skid.values["pump"] = True
        for _ in range(6):
            loop.call(station.tick)
        assert station.runner.state["status"] == "failed"
        assert station.runner.state["message"] == "Step 1: PLC write failed: BadUserAccessDenied"
        assert station.skid.values["speed"] == 20  # from the first run only: step 3 never ran again
        assert _actions(station, "PLC write failed")[-1][:2] == (
            OPERATOR["name"],
            "PLC write failed: BadUserAccessDenied",
        )
        assert (
            _actions(station, "Sequence ended")[-1][2]
            == "Step 1: PLC write failed: BadUserAccessDenied"
        )
        # The existing halt applies to simulator outputs only; nothing else is written to the PLC.
        assert station.skid.values["pump"] is False
        assert link.writes == [("ua_setpoint", 30), ("ua_setpoint", 60)]
    finally:
        station.journal.close()


def test_losing_the_plc_during_a_run_fails_it_without_further_steps(loop):
    link = online_link()
    station = loop.call(lambda: _station(link))
    try:
        station.command(OPERATOR, {"kind": "start", "revision": station.config["revision"]})
        loop.call(station.tick)
        loop.call(station.tick)
        assert station.runner.state["step"] == 2
        link.simulated = {**link.simulated, "state": "retrying", "message": "Read overdue"}
        loop.call(station.tick)
        assert station.runner.state["status"] == "failed"
        assert station.runner.state["message"] == "Step 2: PLC disconnected (Read overdue)"
        link.simulated = {**link.simulated, "state": "online"}
        for _ in range(4):
            loop.call(station.tick)
        assert link.writes == [("ua_setpoint", 30)]
        assert station.skid.values["speed"] == 70
    finally:
        station.journal.close()


def test_manual_plc_writes_wait_for_a_fresh_idle_report_from_the_host_pc(loop):
    link = online_link()
    station = loop.call(lambda: _station(link))
    try:

        def manual(tag_id, value):
            pending = station.command(
                OPERATOR,
                {"kind": "write", "id": tag_id, "value": value, "expected": station.values[tag_id]},
            )
            assert pending is not None
            loop.run(pending)

        assert station.plc_lock == ""
        station.sequence_host = "Line PC"
        # Nothing reported yet (e.g. the station just started): treated as possibly running.
        for run, ttl, reason in (
            ("unknown", 5_000, "has not confirmed it is idle"),
            ("running", 5_000, "A sequence is running on Line PC"),
            ("idle", 0, "has not confirmed it is idle"),
        ):  # an idle report that expired
            station.set_host_run(run, ttl)
            with pytest.raises(ValueError, match=reason):
                manual("ua_setpoint", 40)
            with pytest.raises(ValueError, match=reason):
                manual("ua_command", True)
        assert link.writes == []
        rejected = _actions(station, "PLC write rejected")
        assert len(rejected) == 6 and all(actor == OPERATOR["name"] for actor, _, _ in rejected)
        assert rejected[2][2] == (
            "Setpoint (ua_setpoint · ns=1;s=TempSetpoint): 40 · A sequence is running on "
            "Line PC; manual PLC writes are blocked until it stops"
        )
        # Simulator tags are not PLC writes and stay available.
        assert (
            station.command(OPERATOR, {"kind": "write", "id": "speed", "value": 20, "expected": 70})
            is None
        )

        station.set_host_run("idle", 5_000)
        assert station.plc_lock == ""
        manual("ua_setpoint", 40)
        assert link.writes == [("ua_setpoint", 40)]
        assert _actions(station, "PLC write")[-1][1] == "PLC write"

        # The station runs the sequences again: its own run rule applies, not the PC's.
        station.set_host_run("running", 5_000)
        station.sequence_host = ""
        assert station.plc_lock == ""
        manual("ua_setpoint", 45)
        assert link.writes[-1] == ("ua_setpoint", 45)
    finally:
        station.journal.close()
