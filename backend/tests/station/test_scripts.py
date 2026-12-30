"""Scripts: their triggers, conditions and actions."""

import asyncio
from datetime import datetime

import pytest

from station.automation.checks import LIMITS
from station.automation.script_engine import ScriptEngine, next_daily
from station.automation.script_rules import parse_scripts
from station.automation.virtual_tags import (
    parse_virtual_tags,
    virtual_signals,
)
from station.core.tags import TAGS
from station.runtime.station import Station
from tests.station.automation_setup import ADMIN, calc, entries, script


def test_scripts_enforce_triggers_actions_targets_and_limits():
    write = {"kind": "write", "tag": "speed", "expression": "speed + 1"}
    log = {"kind": "log", "message": " Hello "}
    assert parse_scripts([script([log])], TAGS)[0]["actions"] == [
        {"kind": "log", "message": "Hello"}
    ]
    legacy = {key: value for key, value in script([log]).items() if key != "condition"}
    assert parse_scripts([legacy], TAGS)[0]["condition"] == ""

    def nest(depth):
        return {
            "kind": "if",
            "expression": "pump",
            "do": [nest(depth - 1)] if depth > 1 else [log],
            "else": [],
        }

    assert parse_scripts([script([nest(LIMITS["depth"])])], TAGS)
    signals = [*TAGS, *virtual_signals(parse_virtual_tags([calc("calc_x", "1")], TAGS))]
    for invalid, message in [
        (script([nest(LIMITS["depth"] + 1)]), "nest conditions"),
        (script([log] * (LIMITS["actions"] + 1)), "up to 16 actions"),
        (script([nest(2)] * 6), "up to 16 actions"),
        (script([]), "at least one"),
        (script([{**write, "tag": "level"}]), "writable tag"),
        (script([{**write, "tag": "calc_x"}]), "writable tag"),
        (script([{**write, "expression": "nope"}]), "unknown tag nope"),
        (script([{"kind": "delay", "ms": 0}]), "delay"),
        (script([{"kind": "delay", "ms": 60_001}]), "delay"),
        (script([{"kind": "delay", "ms": 1.5}]), "delay"),
        (script([{"kind": "log", "message": ""}]), "log"),
        (script([{"kind": "exec"}]), "unknown action"),
        (script([log], {"kind": "interval", "seconds": 0}), "repeat every"),
        (script([log], {"kind": "interval", "seconds": 86_401}), "repeat every"),
        (script([log], {"kind": "schedule", "time": "24:00"}), "HH:MM"),
        (script([log], {"kind": "schedule", "time": "7:00"}), "HH:MM"),
        (script([log], {"kind": "change", "tag": "missing"}), "watch"),
        (script([log], {"kind": "rising", "expression": "1 +"}), "trigger"),
        (script([log], {"kind": "cron"}), "unknown trigger"),
        (script([log], condition="level >"), "condition"),
        (script([log], enabled="yes"), "enable flag"),
        (script([log], id="a b"), "IDs"),
    ]:
        with pytest.raises(ValueError, match=message):
            parse_scripts([invalid], signals)
    with pytest.raises(ValueError, match="unique"):
        parse_scripts([script([log]), script([log], id="s2", name="rinse")], TAGS)
    with pytest.raises(ValueError, match="up to 32"):
        parse_scripts(
            [script([log], id=f"s{i}", name=f"S{i}") for i in range(LIMITS["scripts"] + 1)], TAGS
        )


class Recorder:
    def __init__(self) -> None:
        self.writes: list = []
        self.logs: list = []
        self.values: dict = {"level": 50, "pump": False}
        self.now = 0.0
        self.wall = datetime(2026, 12, 21, 6, 0)

    def engine(self) -> ScriptEngine:
        def write(name, tag, value):
            self.writes.append((name, tag, value))

        return ScriptEngine(
            write,
            lambda *entry: self.logs.append(entry),
            lambda: self.values,
            clock=lambda: self.now,
            wall=lambda: self.wall,
        )


async def settle() -> None:
    for _ in range(5):
        await asyncio.sleep(0)


def test_change_and_edge_triggers_fire_only_between_valid_readings():
    async def main():
        rec = Recorder()
        engine = rec.engine()
        log = [{"kind": "log", "message": "fired"}]
        scripts = [
            script(log, {"kind": "change", "tag": "level"}),
            script(log, {"kind": "rising", "expression": "level > 60"}, id="up", name="Up"),
            script(log, {"kind": "falling", "expression": "pump"}, id="down", name="Down"),
        ]

        async def tick(**values):
            rec.values = {**rec.values, **values}
            engine.tick(scripts, rec.values)
            await settle()
            fired = [entry[0] for entry in rec.logs]
            rec.logs.clear()
            return fired

        assert await tick() == []  # first observation only sets the baseline
        assert await tick(level=50) == []
        assert await tick(level=65) == ["script:Rinse", "script:Up"]
        assert await tick(level=65, pump=True) == []
        assert await tick(pump=False) == ["script:Down"]
        del rec.values["level"]
        assert await tick() == []  # unavailable: no change, no edge
        assert await tick(level=70) == []  # back from unavailable re-establishes the baseline
        assert await tick(level=30) == ["script:Rinse"]
        assert await tick(level=70) == ["script:Rinse", "script:Up"]

    asyncio.run(main())


def test_interval_and_daily_schedule_follow_the_injected_clocks():
    assert next_daily(datetime(2026, 12, 21, 6, 0), "07:30") == datetime(2026, 12, 21, 7, 30)
    assert next_daily(datetime(2026, 12, 21, 7, 30), "07:30") == datetime(2026, 12, 22, 7, 30)
    assert next_daily(datetime(2026, 12, 31, 23, 59, 30), "00:00") == datetime(2027, 1, 1, 0, 0)

    async def main():
        rec = Recorder()
        engine = rec.engine()
        every = script([{"kind": "log", "message": "tick"}], {"kind": "interval", "seconds": 10})
        daily = script(
            [{"kind": "log", "message": "day"}],
            {"kind": "schedule", "time": "07:30"},
            id="d",
            name="D",
        )
        fired = []

        async def at(now, wall):
            rec.now, rec.wall = now, wall
            engine.tick([every, daily], rec.values)
            await settle()
            fired.append(sorted(entry[2] for entry in rec.logs))
            rec.logs.clear()

        await at(0, datetime(2026, 12, 21, 7, 0))
        await at(9.5, datetime(2026, 12, 21, 7, 29, 59))
        await at(10, datetime(2026, 12, 21, 7, 30))
        await at(15, datetime(2026, 12, 21, 7, 31))
        await at(65, datetime(2026, 12, 22, 7, 29))  # a stall fires once, not six times
        await at(75, datetime(2026, 12, 22, 7, 30, 1))
        assert fired == [[], [], ["day", "tick"], [], ["tick"], ["day", "tick"]]
        status = engine.status([every, daily])
        assert status[1]["nextRun"] == int(datetime(2026, 12, 23, 7, 30).timestamp() * 1000)
        assert status[0]["runs"] == 3 and status[0]["result"] == "ok"

    asyncio.run(main())


def test_actions_write_log_branch_and_delay_through_the_station():
    async def main():
        station = Station(":memory:")
        try:
            actions = [
                {"kind": "write", "tag": "speed", "expression": "level > 50 ? 80 : 40"},
                {"kind": "delay", "ms": 20},
                {
                    "kind": "if",
                    "expression": "speed == 80",
                    "do": [{"kind": "write", "tag": "drain", "expression": "true"}],
                    "else": [{"kind": "log", "message": "slow"}],
                },
                {"kind": "log", "message": "done"},
            ]
            project = {**station.project, "scripts": [script(actions, enabled=False)]}
            station.command(
                ADMIN, {"kind": "save", "revision": station.config["revision"], "project": project}
            )
            station.skid.values["level"] = 65
            station.run_script(ADMIN, "s1")
            with pytest.raises(ValueError, match="already running"):
                station.run_script(ADMIN, "s1")
            await asyncio.sleep(0.2)
            assert station.skid.values["speed"] == 80 and station.skid.values["drain"] is True
            writes = entries(station, "Script write")
            assert [(e["actor"], e["detail"]) for e in reversed(writes)] == [
                ("script:Rinse", "speed → 80"),
                ("script:Rinse", "drain → true"),
            ]
            assert entries(station, "Script log")[0]["detail"] == "done"
            [status] = station.scripts.status(station.project["scripts"])
            assert status["result"] == "ok" and status["runs"] == 1 and not status["running"]
        finally:
            await station.scripts.close()
            station.journal.close()

    asyncio.run(main())


def test_one_run_at_a_time_and_later_triggers_are_skipped_not_queued():
    async def main():
        rec = Recorder()
        engine = rec.engine()
        slow = script(
            [{"kind": "delay", "ms": 50}, {"kind": "log", "message": "end"}],
            {"kind": "change", "tag": "level"},
        )
        for level in (1, 2, 3, 4):
            rec.values["level"] = level
            engine.tick([slow], rec.values)
            await settle()
        [status] = engine.status([slow])
        assert status["running"] and status["runs"] == 1 and "still active" in status["message"]
        await asyncio.sleep(0.1)
        assert [entry[2] for entry in rec.logs] == ["end"]
        # Disabling a script cancels its active run.
        engine.tick([slow], {**rec.values, "level": 5})
        await settle()
        engine.tick([{**slow, "enabled": False}], rec.values)
        await settle()
        assert engine.status([slow])[0]["result"] == "cancelled"
        await engine.close()

    asyncio.run(main())


def test_conditions_gate_firings_and_failures_are_reported():
    async def main():
        rec = Recorder()
        engine = rec.engine()
        gated = script(
            [{"kind": "log", "message": "x"}], {"kind": "change", "tag": "level"}, condition="pump"
        )
        engine.tick([gated], rec.values)
        rec.values["level"] = 1
        engine.tick([gated], rec.values)
        await settle()
        assert engine.status([gated])[0]["message"] == "Condition false" and not rec.logs
        parsed = parse_scripts(
            [script([{"kind": "if", "expression": "level / 0 > 1", "do": [], "else": []}])], TAGS
        )
        engine.run_now(parsed[0])
        await settle()
        [status] = engine.status(parsed)
        assert status["result"] == "failed" and status["message"] == "If condition unavailable"
        assert rec.logs[-1] == ("script:Rinse", "Script failed", "If condition unavailable")
        await engine.close()

    asyncio.run(main())
