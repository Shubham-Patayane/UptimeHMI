"""Station database: project settings, 1 Hz samples, alarms, audit trail and sync outbox.

`Journal` owns the connection and its transactions. Each part has a module of its own: `samples`,
`alarm_log`, `audit` (with `sidecar`) and `outbox`."""

from bisect import bisect_left
from collections.abc import Callable, Iterator
from contextlib import contextmanager
from typing import Any

from station.alarms.rules import TANK_ALARMS
from station.core import wire
from station.core.wire import MAX_SAFE_INTEGER, InputError, dumps, loads
from station.historian import downsample, open_historian, retention_ms
from station.storage import alarm_mirror
from station.storage.alarm_log import AlarmLog
from station.storage.audit import (
    append_entry,
    open_database,
    prepare_entries,
    sync_sidecar,
    verify_chain,
)
from station.storage.outbox import Outbox, add_quality_column
from station.storage.samples import SampleBuffer

HOUR = 60 * 60 * 1000
# Samples come once a second; one of another station this close to an own one says nothing new.
_SAME_SAMPLE_MS = 1500


def _alone(at: int, held: list[int]) -> bool:
    """Whether none of the sorted times `held` is close to `at`."""
    index = bisect_left(held, at - _SAME_SAMPLE_MS)
    return index == len(held) or held[index] > at + _SAME_SAMPLE_MS


class Journal:
    def __init__(
        self, path: str, sync_id: str | None = None, clock: Callable[[], int] | None = None
    ) -> None:
        self._path = path
        self._db = open_database(path)
        self._next_prune = 0
        self._clock = clock or (lambda: wire.now())
        # Called with each raise or clear once committed; must not block (see notify.Notifier).
        self.on_alarm: Callable[[dict[str, Any]], None] | None = None
        self._db.executescript("""
            PRAGMA journal_mode = WAL;
            PRAGMA synchronous = FULL;
            CREATE TABLE IF NOT EXISTS samples (at INTEGER NOT NULL, payload TEXT NOT NULL);
            CREATE INDEX IF NOT EXISTS sample_time ON samples(at);
            CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, payload TEXT NOT NULL);
        """)
        add_quality_column(self._db, "samples")
        self._samples = SampleBuffer(open_historian(self._db), self._transaction)
        self.historian: Any = self._samples
        self._alarms = AlarmLog(self._db, self._transaction, self.log, lambda: self._clock())
        self._outbox = Outbox(self._db)
        prepare_entries(self._db, path)
        bound = self.read("syncId")
        if sync_id and bound and bound != sync_id:
            self._db.close()
            raise InputError("Station database already bound to another sync ID")
        self.sync_id: str | None = bound or sync_id
        if self.sync_id:
            self._outbox.prepare()
            if not bound:
                self.save("syncId", self.sync_id)
        now = wire.now()
        with self._transaction():
            self._alarms.prepare(now)
        self._drop_expired(now)

    @contextmanager
    def _transaction(self) -> Iterator[None]:
        self._db.execute("BEGIN IMMEDIATE")
        try:
            yield
        except BaseException:
            self._db.execute("ROLLBACK")
            raise
        self._db.execute("COMMIT")
        sync_sidecar(self._path, self._db)

    def _drop_expired(self, now: int) -> None:
        if now < self._next_prune:
            return
        cutoff = now - retention_ms()
        self._samples.drop_before(cutoff)
        self._db.execute("DELETE FROM alarms WHERE clearedAt < ?", (cutoff,))
        self._next_prune = now + HOUR

    def _announce(self, events: list[dict[str, Any]]) -> None:
        if self.on_alarm:
            for item in events:
                self.on_alarm(item)

    def sample(
        self,
        values: dict[str, Any],
        rules: list[dict[str, Any]] = TANK_ALARMS,
        quality: dict[str, Any] | None = None,
    ) -> None:
        at = self._clock()
        with self._samples.lock:
            with self._transaction():
                self._samples.hold(at, values, quality)
                if self.sync_id:
                    self._outbox.add(at, values, quality)
                events = self._alarms.sample(rules, values, at)
                self._drop_expired(at)
        self._announce(events)

    def pending_samples(self, limit: int) -> list[dict[str, Any]]:
        return self._outbox.pending(limit)

    def confirm_samples(self, samples: list[dict[str, Any]]) -> None:
        with self._transaction():
            self._outbox.remove(samples)
            self.save("lastAckAt", wire.now())

    def sync_status(self) -> dict[str, Any]:
        pending = self._outbox.count() if self.sync_id else 0
        return {"stationId": self.sync_id, "pending": pending, "lastAckAt": self.read("lastAckAt")}

    def publish(
        self,
        previous: dict[str, Any],
        next_project: dict[str, Any],
        actor: str,
        values: dict[str, Any],
    ) -> None:
        with self._transaction():
            self.save("project", next_project)
            self._alarms.publish(
                previous, next_project, lambda action, detail: self.log(actor, action, detail)
            )
            allowed = {tag["id"] for tag in previous["opc"]["tags"] if tag["writable"]}
            for tag in next_project["opc"]["tags"]:
                if tag["writable"] != (tag["id"] in allowed):
                    self.log(
                        actor,
                        "Allowed PLC writes" if tag["writable"] else "Blocked PLC writes",
                        f"{tag['label']} ({tag['id']} · {tag['node']})",
                    )
            events = self._alarms.sample(next_project["alarms"], values, self._clock())
            self.log(actor, "Published project", next_project["name"])
        self._announce(events)

    def flush_samples(self) -> None:
        self._samples.flush()

    def history(
        self, since: int, limit: int, end: int = MAX_SAFE_INTEGER, points: int = 0
    ) -> list[dict[str, Any]]:
        rows = self._samples.query(since, limit, end)
        return downsample(rows, points) if points else rows

    def alarms(self) -> list[dict[str, Any]]:
        return self._alarms.recent()

    def active_alarms(self) -> dict[str, Any]:
        return self._alarms.active()

    def acknowledge(self, alarm_id: Any, actor: str) -> None:
        self._alarms.acknowledge(alarm_id, actor)

    def shelve(
        self, rules: list[dict[str, Any]], rule_id: Any, minutes: Any, reason: Any, actor: str
    ) -> None:
        self._alarms.shelve(rules, rule_id, minutes, reason, actor)

    def unshelve(self, rule_id: Any, actor: str) -> None:
        self._alarms.unshelve(rule_id, actor)

    def shelves(self) -> list[dict[str, Any]]:
        return self._alarms.shelves()

    # --- the other station of this project, on a client PC or on the server ---------------------

    def recent_acks(self) -> list[dict[str, Any]]:
        return alarm_mirror.recent_acks(self._db)

    def mirror_alarms(
        self,
        rules: list[dict[str, Any]],
        acks: list[dict[str, Any]],
        shelves: list[dict[str, Any]] | None,
    ) -> None:
        """Take over what operators did on the other station; `shelves` None leaves those here."""
        if not acks and shelves is None:
            return
        with self._transaction():
            alarm_mirror.take_acks(self._db, acks)
            if shelves is not None:
                alarm_mirror.mirror_shelves(self._db, rules, shelves)

    def alarms_between(self, start: int, end: int) -> list[dict[str, Any]]:
        return alarm_mirror.ended_between(self._db, start, end)

    def activity_after(self, seq: int) -> tuple[list[dict[str, Any]], int]:
        """What people and scripts did after entry `seq`, and the number to go on from."""
        rows = self._db.execute(
            "SELECT seq, actor, action, detail FROM entries WHERE seq > ? ORDER BY seq LIMIT 100",
            (seq,),
        ).fetchall()
        entries = [
            {key: row[key] for key in ("actor", "action", "detail")}
            for row in rows
            if row["actor"] != "Server"
        ]
        return entries, rows[-1]["seq"] if rows else seq

    def fill(self, samples: list[dict[str, Any]], alarms: list[dict[str, Any]]) -> None:
        """Add samples from another station where this one has none, and alarms it did not see."""
        if samples:
            held = [
                row["at"]
                for row in self._samples.window(
                    samples[0]["at"] - _SAME_SAMPLE_MS, samples[-1]["at"] + _SAME_SAMPLE_MS
                )
            ]
            missing = [row for row in samples if _alone(row["at"], held)]
        else:
            missing = []
        with self._samples.lock, self._transaction():
            self._samples.write_batch(
                [(row["at"], row["values"], row.get("quality")) for row in missing]
            )
            alarm_mirror.add_missed(self._db, alarms)

    def log(self, actor: str, action: str, detail: str) -> None:
        at = wire.now()
        if self._db.in_transaction:
            append_entry(self._db, at, actor, action, detail)
        else:
            with self._transaction():
                append_entry(self._db, at, actor, action, detail)
        self._drop_expired(at)

    def entries(self) -> list[dict[str, Any]]:
        rows = self._db.execute(
            "SELECT at, actor, action, detail FROM entries ORDER BY seq DESC LIMIT 100"
        )
        return [dict(row) for row in rows]

    def verify(self) -> dict[str, Any]:
        """Check the audit chain; a file database is read on its own connection, so this may run in a thread."""
        if self._path == ":memory:":
            return verify_chain(self._db, self._path)
        db = open_database(self._path)
        try:
            return verify_chain(db, self._path)
        finally:
            db.close()

    def read(self, key: str) -> Any:
        row = self._db.execute("SELECT payload FROM settings WHERE key = ?", (key,)).fetchone()
        return loads(row["payload"]) if row else None

    def save(self, key: str, value: Any) -> None:
        self._db.execute(
            "INSERT INTO settings (key, payload) VALUES (?, ?) "
            "ON CONFLICT(key) DO UPDATE SET payload = excluded.payload",
            (key, dumps(value)),
        )

    def close(self) -> None:
        self.flush_samples()
        self._db.close()
