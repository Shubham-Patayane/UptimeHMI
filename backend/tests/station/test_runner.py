import pytest

from station.sequences.program import DEFAULT_PROGRAM, LIMITS, parse_program
from station.sequences.runner import Runner

WRITE = {"kind": "write", "tag": "speed", "value": 70}
WAIT = {"kind": "wait", "seconds": 1}
UNTIL = {"kind": "until", "tag": "level", "op": ">=", "value": 67, "timeout": 1}
JUMP = {"kind": "jump", "tag": "pump", "op": "==", "value": True, "to": 1}


def program(*steps):
    return {"name": "Test", "steps": list(steps)}


def no_write(*_):
    raise AssertionError("Unexpected write")


@pytest.mark.parametrize(
    "value",
    [
        None,
        {},
        program(),
        {**program(WAIT), "name": " "},
        {**program(WAIT), "name": "x" * (LIMITS["name"] + 1)},
        {"name": "Test", "steps": [WAIT] * (LIMITS["steps"] + 1)},
        {"name": "Test", "steps": [None]},
        {"name": "Test", "steps": [{"kind": "script"}]},
        program({**WRITE, "tag": "level"}),
        program({**WRITE, "value": True}),
        program({**WRITE, "value": 101}),
        program({**WRITE, "value": float("nan")}),
        program({**WAIT, "seconds": 0}),
        program({**WAIT, "seconds": 0.7}),
        program({**UNTIL, "timeout": LIMITS["seconds"] + 1}),
        program({**UNTIL, "value": float("inf")}),
        program({**UNTIL, "value": False}),
        program({**UNTIL, "value": -1}),
        program({**UNTIL, "tag": "unknown"}),
        program({**JUMP, "op": "<"}),
        program({**JUMP, "to": 2}),
        program({**JUMP, "to": 1.5}),
        program(WAIT, {"kind": "repeat", "times": 1, "to": 2}),
        program(WAIT, {"kind": "repeat", "times": LIMITS["repeats"] + 1, "to": 1}),
    ],
)
def test_parser_rejects_invalid_programs(value):
    with pytest.raises(ValueError):
        parse_program(value)


def test_default_program_round_trips():
    assert parse_program(DEFAULT_PROGRAM) == DEFAULT_PROGRAM


def test_start_snapshots_program_serializes_writes_and_rejects_concurrent_starts():
    runner = Runner()
    source = program(WRITE, WAIT, WRITE)
    runner.start(source)
    source["steps"][0] = WAIT
    with pytest.raises(ValueError):
        runner.start(program(WAIT))
    writes = []

    def tick():
        runner.tick({}, lambda *args: writes.append(args))

    tick()
    assert writes == [("speed", 70)]
    tick()
    assert runner.state["step"] == 2
    assert runner.state["stepElapsed"] == 0.5
    tick()
    assert runner.state["step"] == 3
    tick()
    tick()
    assert len(writes) == 2
    assert runner.state["elapsed"] == 2
    assert runner.state["status"] == "completed"


def test_condition_succeeds_on_last_tick_and_false_times_out():
    runner = Runner()
    runner.start(program(UNTIL))
    runner.tick({"level": 60}, no_write)
    runner.tick({"level": 67}, no_write)
    assert runner.state["status"] == "completed"
    runner.start(program(UNTIL, WRITE))
    for level in (60, 66, 67):
        runner.tick({"level": level}, no_write)
    assert runner.state["status"] == "failed"
    assert "Step 1: Timed out" in runner.state["message"]


def test_missing_readings_and_write_errors_fail_closed_and_stop_prevents_writes():
    runner = Runner()
    runner.start(program(UNTIL))
    runner.tick({}, no_write)
    assert runner.state["status"] == "failed"

    def interlock(*_):
        raise RuntimeError("Interlock")

    runner.start(program(WRITE, WRITE))
    runner.tick({}, interlock)
    runner.tick({}, no_write)
    assert runner.state["status"] == "failed"
    assert "Interlock" in runner.state["message"]
    runner.start(program(WRITE))
    runner.stop()
    runner.tick({}, no_write)
    assert runner.state["status"] == "stopped"


def test_nested_repeats_count_additional_passes():
    runner = Runner()
    runner.start(
        program(
            WRITE, {"kind": "repeat", "to": 1, "times": 2}, {"kind": "repeat", "to": 1, "times": 1}
        )
    )
    writes = []
    for _ in range(14):
        runner.tick({}, lambda *args: writes.append(args))
    assert runner.state["status"] == "completed"
    assert len(writes) == 6


def test_jumps_take_one_instruction_per_tick_bounded_globally():
    runner = Runner()
    runner.start(program(JUMP))
    runner.tick({"pump": False}, no_write)
    assert runner.state["status"] == "completed"
    runner.start(program(JUMP))
    for _ in range(LIMITS["executions"]):
        runner.tick({"pump": True}, no_write)
    assert runner.state["executed"] == LIMITS["executions"]
    assert runner.state["status"] == "failed"
    assert "Execution limit" in runner.state["message"]


def test_wait_heavy_loops_are_bounded_by_elapsed_time():
    runner = Runner()
    runner.start(program({**WAIT, "seconds": LIMITS["seconds"]}, JUMP))
    for _ in range(LIMITS["duration"] * 2):
        runner.tick({"pump": True}, no_write)
    assert runner.state["elapsed"] == LIMITS["duration"]
    assert runner.state["status"] == "failed"
    assert "Time limit" in runner.state["message"]


def test_demo_completes_two_rinses_and_restarts_without_resetting_tank():
    runner = Runner()
    values = {"level": 65, "target": 68, "speed": 70, "pump": True, "drain": False}
    for _ in range(2):
        runner.start(DEFAULT_PROGRAM)
        drains = 0
        for _ in range(120):
            if runner.state["status"] != "running":
                break

            def write(tag, value):
                nonlocal drains
                values[tag] = value
                if tag == "drain" and value:
                    drains += 1

            runner.tick(values, write)
            level = values["level"]
            if values["pump"]:
                values["level"] = min(values["target"], level + values["speed"] / 70)
            if values["drain"]:
                values["level"] = max(0, level - 1.5)
        assert runner.state["status"] == "completed"
        assert drains == 2
        assert values["drain"] is False
        assert values["pump"] is True
        assert values["level"] == 68
