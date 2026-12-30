"""Writes to the PLC: who may, what is checked and what the log keeps."""

import pytest

from station.core.project import parse_project
from station.opc import OpcLink, WriteFailed
from station.opc.mapping import DEMO_ENDPOINT, empty_source
from station.runtime.station import Station
from tests.station.conftest import (
    ENGINEER,
    OPERATOR,
    VIEWER,
)
from tests.station.plc_tags import COMMAND, SETPOINT, TANK, FakeLink


def publish_tags(station, tags, **extra):
    project = {**station.project, "opc": {**empty_source(), "tags": tags}, **extra}
    station.command(
        ENGINEER, {"kind": "save", "revision": station.config["revision"], "project": project}
    )


def logged(station, action):
    return [entry for entry in station.journal.entries() if entry["action"].startswith(action)]


def test_engineers_grant_writes_and_every_publish_of_the_flag_is_audited():
    station = Station(":memory:", FakeLink())
    try:
        with pytest.raises(ValueError, match="Engineer"):
            station.command(
                OPERATOR,
                {
                    "kind": "save",
                    "revision": station.config["revision"],
                    "project": {**station.project, "opc": {**empty_source(), "tags": [SETPOINT]}},
                },
            )
        publish_tags(station, [SETPOINT, TANK])
        publish_tags(station, [{**SETPOINT, "writable": False}, TANK])
        assert [
            (e["actor"], e["action"]) for e in logged(station, "") if "PLC writes" in e["action"]
        ] == [
            (ENGINEER["name"], "Blocked PLC writes"),
            (ENGINEER["name"], "Allowed PLC writes"),
        ]
        assert SETPOINT["node"] in logged(station, "Allowed PLC writes")[0]["detail"]
    finally:
        station.journal.close()


def test_write_roles_allow_listed_roles_deny_others_and_omit_keeps_the_usual_check(loop):
    link = FakeLink()
    station = Station(":memory:", link)
    try:
        restricted = {**SETPOINT, "writeRoles": ["engineer"]}
        open_tag = {**COMMAND}
        publish_tags(station, [restricted, open_tag])
        link.sample = {"ua_setpoint": 40, "ua_command": False}

        with pytest.raises(ValueError, match="may not write"):
            station.command(
                OPERATOR, {"kind": "write", "id": "ua_setpoint", "value": 50, "expected": 40}
            )
        assert link.writes == []
        assert "operator may not write" in logged(station, "PLC write rejected")[0]["detail"]

        pending = station.command(
            ENGINEER, {"kind": "write", "id": "ua_setpoint", "value": 50, "expected": 40}
        )
        assert pending is not None
        loop.run(pending)
        pending = station.command(
            OPERATOR, {"kind": "write", "id": "ua_command", "value": True, "expected": False}
        )
        assert pending is not None
        loop.run(pending)
        assert link.writes == [("ua_setpoint", 50), ("ua_command", True)]
    finally:
        station.journal.close()


def test_plc_writes_are_checked_before_sending_and_every_attempt_is_audited(loop):
    link = FakeLink()
    station = Station(":memory:", link)
    try:
        publish_tags(station, [SETPOINT, COMMAND, TANK])
        link.sample = {"ua_setpoint": 40, "ua_command": False, "ua_tank": 2}

        def write(user, tag_id, value, expected):
            pending = station.command(
                user, {"kind": "write", "id": tag_id, "value": value, "expected": expected}
            )
            assert pending is not None
            loop.run(pending)

        rejected = [
            (VIEWER, "ua_setpoint", 50, 40, "Read-only account"),
            (OPERATOR, "ua_tank", 3, 2, "read-only"),
            (OPERATOR, "ua_setpoint", 101, 40, "between 0 and 100"),
            (OPERATOR, "ua_setpoint", -1, 40, "between 0 and 100"),
            (OPERATOR, "ua_setpoint", True, 40, "Expected number"),
            (OPERATOR, "ua_setpoint", float("inf"), 40, "Expected number"),
            (OPERATOR, "ua_command", 1, False, "Expected boolean"),
            (OPERATOR, "ua_setpoint", 50, 41, "another panel"),
        ]
        for user, tag_id, value, expected, reason in rejected:
            with pytest.raises(ValueError, match=reason):
                station.command(
                    user, {"kind": "write", "id": tag_id, "value": value, "expected": expected}
                )
        assert link.writes == []
        assert len(logged(station, "PLC write rejected")) == len(rejected)
        assert logged(station, "PLC write rejected")[-1]["actor"] == VIEWER["name"]

        link.simulated = {**link.simulated, "faults": {"ua_setpoint": "BadNodeIdUnknown"}}
        with pytest.raises(ValueError, match="No valid PLC reading"):
            station.command(
                OPERATOR, {"kind": "write", "id": "ua_setpoint", "value": 50, "expected": 40}
            )
        link.simulated = {**link.simulated, "faults": {}, "state": "retrying"}
        with pytest.raises(ValueError, match="not connected"):
            station.command(
                OPERATOR, {"kind": "write", "id": "ua_setpoint", "value": 50, "expected": 40}
            )
        assert link.writes == []
        link.simulated["state"] = "online"

        write(OPERATOR, "ua_setpoint", 55.5, 40)
        write(ENGINEER, "ua_command", True, False)
        assert link.writes == [("ua_setpoint", 55.5), ("ua_command", True)]
        written = [entry for entry in station.journal.entries() if entry["action"] == "PLC write"]
        assert len(written) == 2 and written[0]["actor"] == ENGINEER["name"]
        assert (
            written[1]["detail"]
            == "Setpoint (ua_setpoint · ns=1;s=TempSetpoint): 40 → 55.5 · PLC reads 55.5"
        )
        # Simulator tags keep the synchronous path.
        assert (
            station.command(OPERATOR, {"kind": "write", "id": "speed", "value": 20, "expected": 70})
            is None
        )

        link.failure = WriteFailed("BadUserAccessDenied")
        with pytest.raises(ValueError, match="PLC write failed: BadUserAccessDenied"):
            write(OPERATOR, "ua_setpoint", 60, 55.5)
        assert (
            logged(station, "PLC write failed")[0]["action"]
            == "PLC write failed: BadUserAccessDenied"
        )
        assert "55.5 → 60" in logged(station, "PLC write failed")[0]["detail"]

        station.command(OPERATOR, {"kind": "start", "revision": station.config["revision"]})
        with pytest.raises(ValueError, match="Stop the sequence"):
            station.command(
                OPERATOR, {"kind": "write", "id": "ua_setpoint", "value": 60, "expected": 55.5}
            )
    finally:
        station.journal.close()


def test_presets_may_carry_plc_values_and_old_presets_parse_unchanged():
    station = Station(":memory:")
    try:
        opc = {**empty_source(), "tags": [SETPOINT, COMMAND, TANK]}
        base = {**station.project, "opc": opc}
        legacy = [{"name": "Normal", "target": 68, "speed": 70}]
        assert parse_project({**base, "recipes": legacy})["recipes"] == legacy
        plc = {"name": "Eco", "values": {"ua_setpoint": 45, "ua_command": False}}
        both = {"name": "Both", "target": 40, "speed": 30, "values": {"ua_setpoint": 60.5}}
        assert parse_project({**base, "recipes": [plc, both]})["recipes"] == [plc, both]
        assert (
            parse_project({**base, "recipes": [{**legacy[0], "values": {}}]})["recipes"] == legacy
        )
        for preset, reason in (
            ({"name": "Empty"}, "needs simulator settings or PLC values"),
            ({"name": "Empty", "values": {}}, "needs simulator settings or PLC values"),
            ({"name": "Half", "target": 40}, "Pump speed"),
            ({"name": "Bad", "values": None}, "must be an object"),
            ({"name": "Bad", "values": []}, "must be an object"),
            ({"name": "Bad", "values": {"ua_tank": 3}}, "ua_tank is not a writable PLC tag"),
            ({"name": "Bad", "values": {"speed": 30}}, "speed is not a writable PLC tag"),
            ({"name": "Bad", "values": {"ua_missing": 3}}, "not a writable"),
            ({"name": "Bad", "values": {"ua_setpoint": 101}}, "Setpoint must be between 0 and 100"),
            ({"name": "Bad", "values": {"ua_setpoint": True}}, "expected number for Setpoint"),
            ({"name": "Bad", "values": {"ua_setpoint": float("nan")}}, "expected number"),
            ({"name": "Bad", "values": {"ua_command": 1}}, "expected boolean for Heat pump enable"),
        ):
            with pytest.raises(ValueError, match=reason):
                parse_project({**base, "recipes": [preset]})
        # Making a preset's tag read-only must fail the save rather than leave a preset that cannot load.
        read_only = {**opc, "tags": [{**SETPOINT, "writable": False}, COMMAND]}
        with pytest.raises(ValueError, match="not a writable"):
            parse_project({**base, "recipes": [plc], "opc": read_only})
    finally:
        station.journal.close()


def test_loading_a_plc_preset_writes_every_value_through_the_checked_write_path(loop):
    link = FakeLink()
    station = Station(":memory:", link)
    try:
        presets = [
            {"name": "Eco", "values": {"ua_setpoint": 45, "ua_command": True}},
            {"name": "Normal", "target": 50, "speed": 40},
        ]
        publish_tags(station, [SETPOINT, COMMAND, TANK], recipes=presets)
        link.sample = {"ua_setpoint": 40, "ua_command": False, "ua_tank": 2}

        def apply(user, index):
            return station.command(
                user, {"kind": "apply", "index": index, "revision": station.config["revision"]}
            )

        with pytest.raises(ValueError, match="Read-only account"):
            apply(VIEWER, 0)
        loop.run(apply(OPERATOR, 0))
        assert link.writes == [("ua_setpoint", 45), ("ua_command", True)]
        written = logged(station, "PLC write")
        assert [e["actor"] for e in written] == [OPERATOR["name"]] * 2
        assert written[1]["detail"] == (
            "Setpoint (ua_setpoint · ns=1;s=TempSetpoint) · preset:Eco: 40 → 45 · PLC reads 45"
        )
        assert logged(station, "Loaded preset")[0]["detail"] == "Eco · 2 of 2 PLC values written"

        # A simulator preset still applies synchronously.
        assert apply(OPERATOR, 1) is None
        assert (station.skid.values["target"], station.skid.values["speed"]) == (50, 40)

        # One refused value refuses the whole preset before anything is sent.
        link.writes.clear()
        link.simulated = {**link.simulated, "faults": {"ua_command": "BadNodeIdUnknown"}}
        with pytest.raises(
            ValueError, match="Eco not loaded: No valid PLC reading for Heat pump enable"
        ):
            apply(OPERATOR, 0)
        assert link.writes == []
        assert "preset:Eco" in logged(station, "PLC write rejected")[0]["detail"]
        assert logged(station, "Preset not loaded")[0]["detail"].startswith(
            "Eco · No valid PLC reading"
        )
        link.simulated = {**link.simulated, "faults": {}, "state": "retrying"}
        with pytest.raises(ValueError, match="not connected"):
            apply(OPERATOR, 0)
        link.simulated["state"] = "online"

        # Failures at the PLC do not stop the remaining writes; they are reported together.
        link.failure = WriteFailed("BadUserAccessDenied")
        with pytest.raises(
            ValueError,
            match="Eco: 2 of 2 PLC writes failed · PLC write failed: BadUserAccessDenied",
        ):
            loop.run(apply(OPERATOR, 0))
        assert len(logged(station, "PLC write failed")) == 2
        assert logged(station, "Loaded preset")[0]["detail"] == "Eco · 0 of 2 PLC values written"
        link.failure = None

        station.command(OPERATOR, {"kind": "start", "revision": station.config["revision"]})
        with pytest.raises(ValueError, match="Stop the sequence"):
            apply(OPERATOR, 0)
    finally:
        station.journal.close()


def test_a_disconnected_link_never_sends_or_queues(loop):
    link = OpcLink([DEMO_ENDPOINT])
    with pytest.raises(ValueError, match="read-only"):
        loop.run(link.write("ua_setpoint", 1))
    link._source = {"endpoint": DEMO_ENDPOINT, "tags": [SETPOINT, TANK]}
    with pytest.raises(ValueError, match="read-only"):
        loop.run(link.write("ua_tank", 1))
    with pytest.raises(ValueError, match="not connected"):
        loop.run(link.write("ua_setpoint", 1))
