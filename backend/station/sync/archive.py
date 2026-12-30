import sqlite3
from typing import Any

from station.core import wire


class Archive:
    """The hub's sample store. Retried batches are idempotent per station and sample ID."""

    def __init__(self, path: str) -> None:
        self._db = sqlite3.connect(path, isolation_level=None, check_same_thread=False)
        self._db.row_factory = sqlite3.Row
        self._db.executescript("""
            PRAGMA journal_mode = WAL;
            PRAGMA synchronous = FULL;
            CREATE TABLE IF NOT EXISTS readings (
              station TEXT NOT NULL, id TEXT NOT NULL, at INTEGER NOT NULL, payload TEXT NOT NULL,
              quality TEXT,
              UNIQUE (station, id)
            );
            CREATE INDEX IF NOT EXISTS reading_time ON readings(station, at);
            CREATE TABLE IF NOT EXISTS receipts (station TEXT PRIMARY KEY, receivedAt INTEGER NOT NULL);
        """)
        if not any(
            column["name"] == "quality"
            for column in self._db.execute("PRAGMA table_info(readings)")
        ):
            self._db.execute("ALTER TABLE readings ADD COLUMN quality TEXT")

    def accept(self, station: str, samples: list[dict[str, Any]]) -> bool:
        """Commit a whole batch, or nothing if any ID was already stored with different content."""
        db = self._db
        db.execute("BEGIN IMMEDIATE")
        try:
            for sample in samples:
                payload = wire.dumps(sample["values"])
                quality = (
                    wire.dumps(sample["quality"]) if sample.get("quality") is not None else None
                )
                inserted = db.execute(
                    "INSERT INTO readings (station, id, at, payload, quality) VALUES (?, ?, ?, ?, ?) "
                    "ON CONFLICT(station, id) DO NOTHING",
                    (station, sample["id"], sample["at"], payload, quality),
                ).rowcount
                if not inserted:
                    existing = db.execute(
                        "SELECT at, payload, quality FROM readings WHERE station = ? AND id = ?",
                        (station, sample["id"]),
                    ).fetchone()
                    if (
                        existing is None
                        or existing["at"] != sample["at"]
                        or existing["payload"] != payload
                        or existing["quality"] != quality
                    ):
                        db.execute("ROLLBACK")
                        return False
            db.execute(
                "INSERT INTO receipts (station, receivedAt) VALUES (?, ?) "
                "ON CONFLICT(station) DO UPDATE SET receivedAt = excluded.receivedAt",
                (station, wire.now()),
            )
            db.execute("COMMIT")
            return True
        except BaseException:
            db.execute("ROLLBACK")
            raise

    def history(self, station: str, since: int, end: int, limit: int) -> list[dict[str, Any]]:
        rows = self._db.execute(
            "SELECT id, at, payload, quality FROM readings WHERE station = ? AND at BETWEEN ? AND ? "
            "ORDER BY at DESC, rowid DESC LIMIT ?",
            (station, since, end, limit),
        ).fetchall()
        samples = []
        for row in reversed(rows):
            sample = {"id": row["id"], "at": row["at"], "values": wire.loads(row["payload"])}
            if row["quality"]:
                sample["quality"] = wire.loads(row["quality"])
            samples.append(sample)
        return samples

    def status(self, station: str) -> dict[str, Any]:
        row = self._db.execute(
            "SELECT receivedAt FROM receipts WHERE station = ?", (station,)
        ).fetchone()
        received = row["receivedAt"] if row else None
        latest = self.history(station, 0, wire.MAX_SAFE_INTEGER, 1)
        if not received:
            state = "waiting"
        else:
            state = "stale" if wire.now() - received > 10_000 else "receiving"
        return {
            "stationId": station,
            "state": state,
            "receivedAt": received,
            "latest": latest[0] if latest else None,
        }

    def close(self) -> None:
        self._db.close()
