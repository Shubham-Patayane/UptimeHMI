"""Logging settings, and the CSV and SQLite files they produce."""

import datetime
import sqlite3

import pytest

from station.core.wire import InputError
from station.datalog import (
    RATES,
    CsvWriter,
    SqliteWriter,
    check_directory,
    validate_config,
)
from tests.station.datalog_setup import (
    settings,
    text,
)


def at(day: int, hour: int, minute: int, second: int = 0, ms: int = 0) -> int:
    moment = datetime.datetime(2026, 12, day, hour, minute, second, tzinfo=datetime.UTC)
    return int(moment.timestamp()) * 1000 + ms


def test_settings_accept_only_offered_rates_formats_rotations_and_full_folders(tmp_path):
    valid = validate_config(
        settings(tmp_path, tags=["level", "level", "ua_line"], formats=["sqlite", "csv"])
    )
    assert valid["tags"] == ["level", "ua_line"]
    assert valid["formats"] == ["csv", "sqlite"]
    for rate in RATES:
        assert validate_config(settings(tmp_path, rate=rate))["rate"] == rate
    for rotation in (15, 60, 360, 1440):
        assert validate_config(settings(tmp_path, rotation=rotation))["rotation"] == rotation
    for invalid in (
        {"rate": 3},
        {"rate": True},
        {"rate": "10"},
        {"formats": []},
        {"formats": ["xlsx"]},
        {"rotation": 30},
        {"rotation": True},
        {"directory": "relative/logs"},
        {"directory": ""},
        {"directory": f"{tmp_path}\n"},
        {"tags": []},
        {"tags": ["bad id"]},
        {"tags": ["x"] * 201},
        {"enabled": "yes"},
        {"sync": None},
        {"source": "camera"},
    ):
        with pytest.raises(InputError):
            validate_config({**settings(tmp_path), **invalid})
    assert validate_config(settings(tmp_path, enabled=False, tags=[]))["tags"] == []
    assert (
        validate_config(settings(tmp_path))["source"] == "server"
    ), "settings saved before the PLC option"
    assert validate_config(settings(tmp_path, source="plc"))["source"] == "plc"
    with pytest.raises(InputError):
        validate_config(None)


def test_directory_check_creates_missing_folders_and_reports_unwritable_ones(tmp_path):
    check_directory(tmp_path / "a" / "b")
    assert (tmp_path / "a" / "b").is_dir()
    blocker = tmp_path / "file.txt"
    blocker.write_text("x")
    with pytest.raises(InputError, match="Cannot write to"):
        check_directory(blocker / "logs")


def test_csv_rotates_at_utc_boundaries_and_when_the_signals_change(tmp_path):
    writer = CsvWriter(tmp_path, "line-1", 15)
    writer.write(
        ["level", "pump"], [(at(21, 10, 7), [65, True]), (at(21, 10, 14, 59, 900), [65.5, None])]
    )
    writer.write(
        ["level", "pump"],
        [
            (at(21, 10, 15), [None, False]),
            (at(21, 10, 29, 59, 999), [1.25, True]),
            (at(21, 10, 30), [2, False]),
        ],
    )
    writer.write(["level"], [(at(21, 10, 31), [3])])
    writer.close()
    names = sorted(path.name for path in tmp_path.iterdir())
    assert names == [
        "line-1_20261221_100700.csv",
        "line-1_20261221_101500.csv",
        "line-1_20261221_103000.csv",
        "line-1_20261221_103100.csv",
    ]
    assert text(tmp_path / names[0]) == (
        "timestamp,level,pump\r\n2026-12-21T10:07:00.000Z,65,1\r\n2026-12-21T10:14:59.900Z,65.5,\r\n"
    )
    assert text(tmp_path / names[1]).splitlines()[1:] == [
        "2026-12-21T10:15:00.000Z,,0",
        "2026-12-21T10:29:59.999Z,1.25,1",
    ]
    assert text(tmp_path / names[3]).splitlines() == [
        "timestamp,level",
        "2026-12-21T10:31:00.000Z,3",
    ]


@pytest.mark.parametrize(
    ("rotation", "last", "first"),
    [
        (60, at(21, 10, 59, 59, 999), at(21, 11, 0)),
        (360, at(21, 5, 59, 59, 999), at(21, 6, 0)),
        (1440, at(21, 23, 59, 59, 999), at(22, 0, 0)),
    ],
)
def test_csv_boundaries_for_hourly_six_hourly_and_daily_files(tmp_path, rotation, last, first):
    writer = CsvWriter(tmp_path, "p", rotation)
    writer.write(["level"], [(last - 1000, [1]), (last, [2]), (first, [3])])
    writer.close()
    files = sorted(tmp_path.iterdir())
    assert [len(text(path).splitlines()) for path in files] == [3, 2]
    assert (
        files[1].name
        == f"p_{datetime.datetime.fromtimestamp(first // 1000, datetime.UTC):%Y%m%d_%H%M%S}.csv"
    )


def test_a_restart_within_the_same_second_never_overwrites_a_file(tmp_path):
    for value in (1, 2):
        writer = CsvWriter(tmp_path, "p", 60)
        writer.write(["level"], [(at(21, 9, 0), [value])])
        writer.close()
    assert sorted(path.name for path in tmp_path.iterdir()) == [
        "p_20261221_090000.csv",
        "p_20261221_090000_2.csv",
    ]


def test_sqlite_keeps_real_readings_in_a_time_indexed_narrow_table(tmp_path):
    writer = SqliteWriter(tmp_path, "line-1")
    writer.write(["level", "pump"], [(1000, [65.5, True]), (1100, [None, False])])
    writer.write(["level", "pump"], [(1200, [None, None])])
    writer.close()
    db = sqlite3.connect(tmp_path / "line-1.sqlite")
    try:
        assert db.execute("SELECT ts, tag, value FROM samples ORDER BY ts, tag").fetchall() == [
            (1000, "level", 65.5),
            (1000, "pump", 1),
            (1100, "pump", 0),
        ]
        plan = db.execute(
            "EXPLAIN QUERY PLAN SELECT * FROM samples WHERE ts BETWEEN 1 AND 2"
        ).fetchall()
        assert "samples_ts" in str(plan)
    finally:
        db.close()
    writer = SqliteWriter(tmp_path, "line-1")
    writer.write(["level"], [(1300, [12], ["Good"], [1250])])
    writer.close()
    db = sqlite3.connect(tmp_path / "line-1.sqlite")
    try:
        assert db.execute("SELECT quality, sourceAt FROM samples WHERE ts = 1300").fetchone() == (
            "Good",
            1250,
        )
    finally:
        db.close()
