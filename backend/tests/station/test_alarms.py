import sqlite3
import time

import pytest

from station.alarms import (
    ALARM_LIMIT,
    MAX_DELAY_MS,
    TANK_ALARMS,
    alarm_condition,
    parse_alarms,
    parse_shelve,
)
from station.core import wire
from station.core.project import parse_project
from station.core.tags import TAGS
from station.opc import OpcLink
from station.opc.mapping import empty_source
from station.runtime.station import Station
from station.storage.journal import Journal
from tests.station.conftest import ENGINEER, OPERATOR, VIEWER

ENGINEER = {**ENGINEER, "name": "Dana"}
OPERATOR = {**OPERATOR, "name": "Leo"}
PUMP = {
    "id": "pump-on",
    "label": "Pump running",
    "tag": "pump",
    "severity": "critical",
    "enabled": True,
    "kind": "state",
    "state": True,
}
PRESSURE = {
    "id": "pressure-low",
    "label": "Low pressure",
    "tag": "ua_pressure",
    "severity": "warning",
    "enabled": True,
    "kind": "low",
    "threshold": 2,
    "hysteresis": 0.5,
}
SOURCE = {
    **empty_source(),
    "tags": [
        {
            "id": "ua_pressure",
            "label": "Pressure",
            "type": "number",
            "unit": "bar",
            "min": 0,
            "max": 10,
            "writable": False,
            "node": "ns=1;s=P",
        },
        {
            "id": "ua_ready",
            "label": "Ready",
            "type": "boolean",
            "unit": "",
            "min": 0,
            "max": 1,
            "writable": False,
            "node": "ns=1;s=Ready",
        },
    ],
}


def publish(station, alarms, opc=None):
    project = station.project
    station.command(
        ENGINEER,
        {
            "kind": "save",
            "revision": station.config["revision"],
            "project": {**project, "alarms": alarms, "opc": opc or project["opc"]},
        },
    )


@pytest.fixture
def station():
    instance = Station(":memory:")
    yield instance
    instance.journal.close()


def test_legacy_projects_receive_tank_limits_but_empty_list_stays_empty(station):
    project = station.project
    legacy = {key: value for key, value in project.items() if key != "alarms"}
    assert parse_project(legacy)["alarms"] == TANK_ALARMS
    assert parse_project({**project, "alarms": []})["alarms"] == []
    with pytest.raises(ValueError, match="Missing signal"):
        parse_project({**project, "alarms": [PRESSURE]})
    with pytest.raises(ValueError, match="unique"):
        parse_alarms([PUMP, PUMP], TAGS)
    with pytest.raises(ValueError, match="up to"):
        parse_alarms([PUMP] * (ALARM_LIMIT + 1), TAGS)


@pytest.mark.parametrize(
    "invalid",
    [
        None,
        {**PUMP, "label": " "},
        {**PUMP, "id": "two words"},
        {**PUMP, "label": "bad\nlabel"},
        {**PUMP, "tag": "level"},
        {**PUMP, "severity": "other"},
        {**PUMP, "enabled": 1},
        {**PUMP, "state": 0},
        {**PUMP, "action": "write"},
        {**PUMP, "kind": "other"},
        {**PRESSURE, "tag": "drain"},
        {**PRESSURE, "threshold": float("nan")},
        {**PRESSURE, "threshold": 11},
        {**PRESSURE, "hysteresis": -1},
        {**PRESSURE, "hysteresis": float("inf")},
        {**PRESSURE, "hysteresis": 9},
    ],
)
def test_invalid_rules_are_rejected(invalid):
    with pytest.raises(ValueError):
        parse_alarms([invalid], [*TAGS, *SOURCE["tags"]])


def test_zero_hysteresis_trips_on_equality_and_invalid_samples_never_clear():
    for kind in ("high", "low"):
        rule = {**PRESSURE, "kind": kind, "hysteresis": 0}
        assert alarm_condition(rule, 2) == "raise"
        assert alarm_condition(rule, 1.99 if kind == "high" else 2.01) == "clear"
        for bad in (None, False, "2", float("nan"), float("inf"), float("-inf")):
            assert alarm_condition(rule, bad) == "unavailable"
    assert alarm_condition(PUMP, 0) == "unavailable"
    assert alarm_condition({**PUMP, "enabled": False}, True) == "disabled"


def test_engineering_changes_are_guarded_audited_and_distinct_from_ack(station):
    journal = station.journal
    revision, project = station.config["revision"], station.project
    command = {"kind": "save", "revision": revision, "project": {**project, "alarms": [PUMP]}}
    with pytest.raises(ValueError, match="Engineer"):
        station.command(OPERATOR, command)
    with pytest.raises(ValueError, match="Read-only"):
        station.command(VIEWER, command)
    with pytest.raises(ValueError, match="unique"):
        publish(station, [PUMP, PUMP])
    assert station.config["revision"] == revision
    station.command(ENGINEER, command)
    with pytest.raises(ValueError, match="changed"):
        station.command(ENGINEER, command)
    alarm = journal.alarms()[0]
    assert alarm["ruleId"] == PUMP["id"]
    assert alarm["severity"] == "critical"
    ack = {"kind": "ack", "id": alarm["id"]}
    with pytest.raises(ValueError, match="Read-only"):
        station.command(VIEWER, ack)
    station.command(OPERATOR, ack)
    with pytest.raises(ValueError, match="already"):
        station.command(OPERATOR, ack)
    publish(station, [{**PUMP, "label": "New label"}])
    station.tick()
    station.tick()
    [current] = journal.alarms()
    assert current["id"] == alarm["id"]
    assert current["ackBy"] == OPERATOR["name"]
    assert current["clearedAt"] is None
    assert current["label"] == "New label"
    publish(station, [{**PUMP, "enabled": False}])
    assert journal.alarms()[0]["clearReason"] == "disabled"
    publish(station, [PUMP])
    assert journal.alarms()[0]["id"] != alarm["id"]
    assert journal.alarms()[0]["ackAt"] is None
    publish(station, [{**PUMP, "tag": "drain", "state": False}])
    assert journal.alarms()[1]["clearReason"] == "changed"
    publish(station, [])
    assert journal.alarms()[0]["clearReason"] == "removed"
    assert station.skid.values["pump"] is True
    assert station.skid.values["drain"] is False
    entries = journal.entries()
    for action in ("Added", "Edited", "Disabled", "Enabled", "Removed"):
        assert any(
            e["actor"] == ENGINEER["name"]
            and e["action"] == f"{action} alarm rule"
            and PUMP["id"] in e["detail"]
            for e in entries
        )
    assert any(
        e["actor"] == OPERATOR["name"] and e["action"] == "Acknowledge alarm" for e in entries
    )


class FakeLink(OpcLink):
    """No network or certificates: exposes simulated readings and health to the station."""

    def __init__(self) -> None:
        super().__init__()
        self.sample: dict = {}
        self.simulated = {"state": "online", "faults": {}, "lastRead": wire.now(), "message": ""}

    @property
    def status(self):
        return self.simulated

    @property
    def values(self):
        return self.sample

    def tick(self) -> None:
        pass


def test_ua_alarms_survive_bad_data_disconnect_and_reopen_until_valid_reset(tmp_path):
    path = str(tmp_path / "test.sqlite")
    link = FakeLink()
    ready = {**PUMP, "id": "not-ready", "tag": "ua_ready", "state": False}

    def sample(station):
        station.tick()
        station.tick()

    first = Station(path, link)
    try:
        publish(first, [PRESSURE, ready], SOURCE)
        with pytest.raises(ValueError, match="Missing signal"):
            publish(first, [PRESSURE, ready], empty_source())
        with pytest.raises(ValueError, match="read-only"):
            first.command(
                ENGINEER, {"kind": "write", "id": "ua_ready", "value": True, "expected": False}
            )
        link.sample = {"ua_pressure": 2, "ua_ready": False}
        sample(first)
        sample(first)
        assert len(first.journal.alarms()) == 2
        first.command(OPERATOR, {"kind": "ack", "id": first.journal.alarms()[0]["id"]})
        active = first.journal.alarms()
        link.sample = {}
        sample(first)
        link.sample = {"ua_pressure": 9, "ua_ready": True}
        link.simulated["faults"] = {"ua_pressure": "Bad", "ua_ready": "Bad"}
        sample(first)
        link.simulated["faults"] = {}
        link.simulated["state"] = "off"
        sample(first)
        assert first.journal.alarms() == active
    finally:
        first.journal.close()

    reopened = Station(path, link)
    try:
        assert reopened.project["alarms"] == [PRESSURE, ready]
        assert reopened.journal.alarms()[0]["ackBy"] == OPERATOR["name"]
        assert all(a["clearedAt"] is None for a in reopened.journal.alarms())
        link.simulated["state"] = "online"
        link.sample = {"ua_pressure": 2.49, "ua_ready": True}
        sample(reopened)
        assert [a["ruleId"] for a in reopened.journal.alarms() if a["clearedAt"] is None] == [
            PRESSURE["id"]
        ]
        link.sample["ua_pressure"] = 2.5
        sample(reopened)
        assert all(a["clearReason"] == "normal" for a in reopened.journal.alarms())
    finally:
        reopened.journal.close()


def test_alarm_levels_info_severity_and_options_round_trip_with_defaults_omitted():
    signals = [*TAGS, *SOURCE["tags"]]
    hihi = {**PRESSURE, "id": "p-hihi", "kind": "hihi", "threshold": 9, "severity": "info"}
    lolo = {**PRESSURE, "id": "p-lolo", "kind": "lolo", "threshold": 1}
    assert parse_alarms([hihi, lolo], signals) == [hihi, lolo]
    defaults = {**PUMP, "onDelayMs": 0, "offDelayMs": 0, "notify": False}
    assert parse_alarms([defaults], TAGS) == [PUMP]
    tuned = {**PUMP, "onDelayMs": 5000, "offDelayMs": MAX_DELAY_MS, "notify": True}
    assert parse_alarms([tuned], TAGS) == [tuned]
    for invalid in (
        {**PUMP, "onDelayMs": -1},
        {**PUMP, "offDelayMs": MAX_DELAY_MS + 1},
        {**PUMP, "onDelayMs": 1.5},
        {**PUMP, "onDelayMs": True},
        {**PUMP, "onDelayMs": None},
        {**PUMP, "notify": 1},
        {**hihi, "threshold": 1, "hysteresis": 2},
        {**lolo, "threshold": 9, "hysteresis": 2},
    ):
        with pytest.raises(ValueError):
            parse_alarms([invalid], signals)
    assert [alarm_condition(hihi, v) for v in (9, 8.6, 8.5)] == ["raise", "hold", "clear"]
    assert [alarm_condition(lolo, v) for v in (1, 1.4, 1.5)] == ["raise", "hold", "clear"]
    assert parse_shelve(None, " Maintenance ") == (None, "Maintenance")
    for minutes, reason in ((30, "x"), (True, "x"), (15, " "), (15, "a\nb"), (15, "x" * 121)):
        with pytest.raises(ValueError):
            parse_shelve(minutes, reason)


class Clock:
    def __init__(self) -> None:
        self.at = wire.now()

    def __call__(self) -> int:
        return self.at


def test_on_and_off_delays_need_the_condition_to_hold_continuously():
    clock = Clock()
    journal = Journal(":memory:", clock=clock)
    rule = {**PUMP, "onDelayMs": 3000, "offDelayMs": 2000}
    seen = []
    journal.on_alarm = lambda item: seen.append((item["event"], item["at"]))

    def step(ms, pump):
        clock.at += ms
        journal.sample({"pump": pump}, [rule])
        return [a["clearedAt"] is None for a in journal.alarms()]

    try:
        assert step(0, True) == []
        assert step(2000, True) == []
        assert step(500, None) == []  # an unavailable reading restarts the on-delay
        assert step(500, True) == []
        assert step(2999, True) == []
        assert step(1, True) == [True]
        assert step(1000, False) == [True]
        assert step(1000, True) == [True]  # a relapse restarts the off-delay
        assert step(1000, False) == [True]
        assert step(1999, False) == [True]
        assert step(1, False) == [False]
        assert [event for event, _ in seen] == ["raise", "clear"]
        assert journal.alarms()[0]["clearedAt"] == seen[1][1]
    finally:
        journal.close()


def test_operators_shelve_with_a_reason_and_shelves_expire_audited(station):
    clock = Clock()
    journal = station.journal
    journal._clock = clock
    publish(station, [PUMP])
    [alarm] = journal.alarms()
    assert alarm["clearedAt"] is None
    shelve = {"kind": "shelve", "ruleId": PUMP["id"], "minutes": 15, "reason": "Pump maintenance"}
    with pytest.raises(ValueError, match="Read-only"):
        station.command(VIEWER, shelve)
    for invalid, message in (
        ({"reason": " "}, "reason"),
        ({"minutes": 30}, "Shelve for"),
        ({"minutes": True}, "Shelve for"),
        ({"ruleId": "other"}, "Unknown alarm rule"),
    ):
        with pytest.raises(ValueError, match=message):
            station.command(OPERATOR, {**shelve, **invalid})
    with pytest.raises(ValueError, match="not shelved"):
        station.command(OPERATOR, {"kind": "unshelve", "ruleId": PUMP["id"]})
    station.command(OPERATOR, shelve)
    assert journal.alarms()[0]["clearReason"] == "shelved"
    assert journal.shelves() == [
        {
            "ruleId": PUMP["id"],
            "by": OPERATOR["name"],
            "at": clock.at,
            "until": clock.at + 15 * 60_000,
            "reason": "Pump maintenance",
        }
    ]
    journal.sample({"pump": True}, [PUMP])
    assert len(journal.alarms()) == 1
    clock.at += 15 * 60_000
    assert journal.shelves() == []
    journal.sample({"pump": True}, [PUMP])
    assert journal.alarms()[0]["clearedAt"] is None and len(journal.alarms()) == 2
    station.command(OPERATOR, {**shelve, "minutes": None})
    assert journal.shelves()[0]["until"] is None
    station.command(OPERATOR, {"kind": "unshelve", "ruleId": PUMP["id"]})
    assert journal.shelves() == []
    station.command(OPERATOR, {**shelve, "minutes": 60})
    publish(station, [])
    assert journal.shelves() == []
    actions = [(e["actor"], e["action"]) for e in journal.entries()]
    assert actions.count((OPERATOR["name"], "Shelve alarm")) == 3
    assert (OPERATOR["name"], "Unshelve alarm") in actions
    assert ("Server", "Shelve expired") in actions
    assert any(
        "Pump maintenance" in e["detail"] and "for 15 min" in e["detail"] for e in journal.entries()
    )


def test_legacy_rows_retain_identity_and_ack_and_identical_labels_no_longer_collide(tmp_path):
    path = str(tmp_path / "test.sqlite")
    at = int(time.time() * 1000)
    old = sqlite3.connect(path)
    old.executescript("""
        CREATE TABLE alarms (id INTEGER PRIMARY KEY AUTOINCREMENT, label TEXT NOT NULL,
          raisedAt INTEGER NOT NULL, clearedAt INTEGER, ackBy TEXT, ackAt INTEGER);
        CREATE UNIQUE INDEX active_alarm ON alarms(label) WHERE clearedAt IS NULL;
    """)
    old.execute(
        "INSERT INTO alarms VALUES (?, ?, ?, ?, ?, ?)", (42, "High tank level", at, None, "Lee", at)
    )
    old.commit()
    old.close()
    journal = Journal(path)
    try:
        first = journal.alarms()[0]
        assert first == {
            "id": 42,
            "label": "High tank level",
            "raisedAt": at,
            "clearedAt": first["clearedAt"],
            "ruleId": "tank-high",
            "tag": "level",
            "severity": "warning",
            "clearReason": "restart",
            "ackBy": "Lee",
            "ackAt": at,
        }
        assert first["clearedAt"] is not None
        rules = [PUMP, {**PUMP, "id": "another"}]
        journal.sample({"pump": True}, rules)
        journal.sample({"pump": True}, rules)
        assert [a["id"] for a in journal.alarms()] == [44, 43, 42]
    finally:
        journal.close()
