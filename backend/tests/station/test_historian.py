import json
from datetime import UTC, datetime

from station.historian import (
    FallbackHistorian,
    InfluxHistorian,
    SqliteHistorian,
    TimescaleHistorian,
    downsample,
    open_historian,
    retention_days,
)
from station.storage.journal import Journal


class FakeCursor:
    def __init__(self, rows):
        self._rows = rows

    def fetchall(self):
        return self._rows


class FakeTimescale:
    def __init__(self, fail=False):
        self.fail = fail
        self.rows: list[tuple] = []

    def execute(self, sql, params=None):
        if self.fail:
            raise RuntimeError("server unreachable")
        text = " ".join(sql.split())
        if text.startswith("INSERT"):
            self.rows.append(params)
            return FakeCursor([])
        if text.startswith("SELECT at"):
            if params is not None and len(params) == 3:
                since, end, limit = params
                picked = [row for row in self.rows if since <= row[0] <= end][-limit:]
                return FakeCursor([(row[0], row[1], row[2]) for row in reversed(picked)])
            since, end = params
            picked = [row for row in self.rows if since <= row[0] <= end]
            return FakeCursor([(row[0], row[1], row[2]) for row in picked])
        if text.startswith("DELETE"):
            cutoff = params[0]
            self.rows = [row for row in self.rows if row[0] >= cutoff]
            return FakeCursor([])
        return FakeCursor([])


def test_sqlite_historian_writes_queries_and_prunes(clock=None):
    ticks = iter((1000, 2000, 3000, 4000))
    journal = Journal(":memory:", clock=lambda: next(ticks))
    try:
        mark = {"level": {"status": "Good", "sourceAt": 1, "good": True, "stale": False}}
        journal.sample({"level": 10}, quality=mark)
        journal.sample({"level": 20})
        rows = journal.history(0, 10)
        assert [row["values"]["level"] for row in rows] == [10, 20]
        assert rows[0]["quality"]["level"]["good"] is True
        journal.historian.retention(rows[-1]["at"])
        left = journal.history(0, 10)
        assert [row["values"]["level"] for row in left] == [20]
        assert journal.historian.status()["backend"] == "sqlite"
    finally:
        journal.close()


def test_hub_outbox_keeps_quality_with_each_sample():
    journal = Journal(":memory:", "west")
    try:
        mark = {"level": {"status": "Good", "sourceAt": 9, "good": True, "stale": False}}
        journal.sample({"level": 10}, quality=mark)
        pending = journal.pending_samples(10)
        assert pending[-1]["values"]["level"] == 10
        assert pending[-1]["quality"]["level"]["sourceAt"] == 9
    finally:
        journal.close()


def test_timescale_adapter_round_trips_with_a_fake_connection():
    fake = FakeTimescale()
    remote = TimescaleHistorian("postgresql://example", connect=lambda _dsn: fake)
    assert remote.ready
    remote.write(1000, {"level": 12}, {"level": {"status": "Good", "good": True}})
    rows = remote.query(0, 10, 2000)
    assert rows[0]["values"]["level"] == 12
    remote.retention(2000)
    assert remote.query(0, 10, 3000) == []


def test_unreachable_timescale_keeps_sqlite_and_reports_status():
    journal = Journal(":memory:")
    try:
        remote = TimescaleHistorian(
            "postgresql://example", connect=lambda _dsn: FakeTimescale(fail=True)
        )
        journal.historian = FallbackHistorian(SqliteHistorian(journal._db), remote)
        journal.sample({"level": 33})
        assert journal.history(0, 10)[-1]["values"]["level"] == 33
        status = journal.historian.status()
        assert status["backend"] == "sqlite" and status["ok"] is True
        assert "unavailable" in status["message"].lower() or "TimescaleDB" in status["message"]
        opened = open_historian(journal._db, "")
        assert opened.status()["backend"] == "sqlite"
    finally:
        journal.close()


def test_missing_driver_does_not_stop_the_station(monkeypatch):
    journal = Journal(":memory:")
    try:

        def boom(_dsn):
            raise ImportError("psycopg")

        remote = TimescaleHistorian("postgresql://example", connect=boom)
        assert remote.ready is False
        historian = FallbackHistorian(SqliteHistorian(journal._db), remote)
        historian.write(5, {"level": 1})
        assert historian.query(0, 10)[-1]["values"]["level"] == 1
        assert historian.status()["backend"] == "sqlite"
    finally:
        journal.close()


def test_sqlite_window_returns_every_sample_in_range():
    journal = Journal(":memory:")
    try:
        journal.sample({"level": 1})
        journal.sample({"level": 2})
        rows = journal.historian.window(0, 10**15)
        assert [row["values"]["level"] for row in rows] == [1, 2]
    finally:
        journal.close()


def test_fake_timescale_query_uses_millisecond_stamps():
    fake = FakeTimescale()
    remote = TimescaleHistorian("postgresql://example", connect=lambda _dsn: fake)
    stamp = datetime.fromtimestamp(1.5, UTC)
    fake.rows.append((stamp, {"level": 7}, None))
    assert remote.query(0, 10, 2000)[0]["at"] == 1500


def test_sqlite_write_batch_inserts_every_row():
    journal = Journal(":memory:")
    try:
        journal.historian.write_batch([(10, {"level": 1}, None), (20, {"level": 2}, None)])
        assert [row["values"]["level"] for row in journal.history(0, 10)] == [1, 2]
    finally:
        journal.close()


def test_downsample_averages_numbers_and_keeps_gaps():
    samples = [
        {"at": 0, "values": {"level": 0, "pump": True}, "quality": {"level": {"good": True}}},
        {"at": 1000, "values": {"level": 10, "pump": True}, "quality": {"level": {"good": True}}},
        {"at": 2000, "values": {"pump": True}, "quality": {"level": {"good": False}}},
        {"at": 3000, "values": {"level": 30, "pump": False}, "quality": {"level": {"good": True}}},
    ]
    rows = downsample(samples, 2)
    assert len(rows) == 2
    assert rows[0]["values"]["level"] == 5
    assert "level" not in rows[1]["values"]


class FakeInflux:
    def __init__(self):
        self.points: list[tuple[int, str]] = []

    def __call__(self, method, path, **kwargs):
        if method == "GET":
            return self
        if "/write" in path:
            for line in str(kwargs.get("content", "")).splitlines():
                at = int(line.rsplit(" ", 1)[1]) // 1_000_000
                start = line.index('payload="') + len('payload="')
                end = line.rindex('" ')
                payload = line[start:end].replace('\\"', '"').replace("\\\\", "\\")
                self.points.append((at, payload))
            return self
        if "/query" in path:
            rows = [",result,table,_time,_value,_field,_measurement"]
            for at, payload in self.points:
                stamp = datetime.fromtimestamp(at / 1000, UTC).isoformat().replace("+00:00", "Z")
                rows.append(
                    f',_result,0,{stamp},"{payload.replace(chr(34), chr(34) * 2)}",payload,uptime_hmi'
                )
            self.text = "\n".join(rows) + "\n"
            return self
        if "/delete" in path:
            stop = json.loads(kwargs.get("content", "{}"))["stop"]
            cutoff = int(datetime.fromisoformat(stop.replace("Z", "+00:00")).timestamp() * 1000)
            self.points = [(at, payload) for at, payload in self.points if at >= cutoff]
            return self
        raise RuntimeError(path)

    text = ""


def test_influx_query_and_window_read_the_server_after_restart():
    store = FakeInflux()
    first = InfluxHistorian("http://influx.example", bucket="uptime_hmi", request=store)
    first.write(1000, {"level": 1})
    first.write(2000, {"level": 2})
    restarted = InfluxHistorian("http://influx.example", bucket="uptime_hmi", request=store)
    assert [row["values"]["level"] for row in restarted.query(0, 10, 3000)] == [1, 2]
    assert [row["values"]["level"] for row in restarted.window(0, 3000)] == [1, 2]


def test_influx_retention_deletes_old_samples_on_the_server():
    store = FakeInflux()
    remote = InfluxHistorian("http://influx.example", bucket="uptime_hmi", request=store)
    remote.write(1000, {"level": 1})
    remote.write(2000, {"level": 2})
    remote.retention(2000)
    restarted = InfluxHistorian("http://influx.example", bucket="uptime_hmi", request=store)
    assert [row["values"]["level"] for row in restarted.query(0, 10, 3000)] == [2]


def test_unreachable_influx_keeps_sqlite_and_reports_status():
    journal = Journal(":memory:")
    try:

        def boom(*_args, **_kwargs):
            raise RuntimeError("influx down")

        remote = InfluxHistorian("http://127.0.0.1:9", request=boom)
        assert remote.ready is False
        journal.historian = FallbackHistorian(SqliteHistorian(journal._db), influx=remote)
        journal.sample({"level": 44})
        assert journal.history(0, 10)[-1]["values"]["level"] == 44
        status = journal.historian.status()
        assert status["backend"] == "sqlite"
        assert "InfluxDB" in status["message"]
    finally:
        journal.close()


def test_held_sample_keeps_the_values_it_was_given():
    journal = Journal(":memory:")
    try:
        live = {"level": 65, "speed": 70}
        marks = {"level": {"good": True, "status": "Good"}}
        journal.sample(live, quality=marks)
        live["level"] = 67.52
        live["speed"] = 44
        marks["level"]["good"] = False
        row = journal.history(0, 10)[0]
        assert row["values"] == {"level": 65, "speed": 70}
        assert row["quality"]["level"]["good"] is True
    finally:
        journal.close()


def test_journal_flushes_held_samples_before_history():
    journal = Journal(":memory:")
    try:
        journal.sample({"level": 1})
        journal.sample({"level": 2})
        journal.sample({"level": 3})
        assert [row["values"]["level"] for row in journal.history(0, 10)] == [1, 2, 3]
        journal.sample({"level": 4})
        journal.sample({"level": 5})
        journal.sample({"level": 6})
        journal.sample({"level": 7})
        rows = journal.historian.window(0, 10**15)
        assert [row["values"]["level"] for row in rows] == [1, 2, 3, 4, 5, 6, 7]
    finally:
        journal.close()


def test_history_downsamples_a_long_window():
    journal = Journal(":memory:")
    try:
        for index in range(20):
            journal.sample({"level": index})
        rows = journal.history(0, 100, points=5)
        assert 1 <= len(rows) <= 5
        assert all("level" in row["values"] for row in rows)
    finally:
        journal.close()


def test_retention_days_reads_the_environment(monkeypatch):
    monkeypatch.setenv("UPTIME_HMI_RETENTION_DAYS", "14")
    assert retention_days() == 14
    monkeypatch.setenv("UPTIME_HMI_RETENTION_DAYS", "nope")
    assert retention_days() == 7


def test_shared_remote_does_not_mix_project_samples():
    fake = FakeTimescale()
    remote = TimescaleHistorian("postgresql://example", connect=lambda _dsn: fake)
    north_journal = Journal(":memory:")
    south_journal = Journal(":memory:")
    try:
        north = FallbackHistorian(SqliteHistorian(north_journal._db), remote)
        south = FallbackHistorian(SqliteHistorian(south_journal._db), remote)
        north.write(1000, {"level": 11})
        south.write(1000, {"level": 22})
        assert [row["values"]["level"] for row in north.query(0, 10, 2000)] == [11]
        assert [row["values"]["level"] for row in south.query(0, 10, 2000)] == [22]
        assert [row["values"]["level"] for row in north.window(0, 2000)] == [11]
        assert [row["values"]["level"] for row in south.window(0, 2000)] == [22]
    finally:
        north_journal.close()
        south_journal.close()
