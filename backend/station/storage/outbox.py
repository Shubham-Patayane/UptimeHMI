"""Samples waiting to be confirmed by the sync server."""

import sqlite3
import uuid
from typing import Any

from station.core.wire import dumps, loads


class Outbox:
    """Keeps queueing while credentials are absent. Local retention must never remove an
    unconfirmed sample, even across a long outage or a restart."""

    def __init__(self, db: sqlite3.Connection) -> None:
        self._db = db

    def prepare(self) -> None:
        self._db.execute(
            "CREATE TABLE IF NOT EXISTS outbox (id TEXT PRIMARY KEY, at INTEGER NOT NULL, payload TEXT NOT NULL)"
        )
        add_quality_column(self._db, "outbox")

    def add(self, at: int, values: dict[str, Any], quality: dict[str, Any] | None) -> None:
        self._db.execute(
            "INSERT INTO outbox (id, at, payload, quality) VALUES (?, ?, ?, ?)",
            (
                str(uuid.uuid4()),
                at,
                dumps(values),
                dumps(quality) if quality is not None else None,
            ),
        )

    def pending(self, limit: int) -> list[dict[str, Any]]:
        columns = {column["name"] for column in self._db.execute("PRAGMA table_info(outbox)")}
        select = (
            "SELECT id, at, payload, quality FROM outbox ORDER BY rowid LIMIT ?"
            if "quality" in columns
            else ("SELECT id, at, payload FROM outbox ORDER BY rowid LIMIT ?")
        )
        samples = []
        for row in self._db.execute(select, (limit,)):
            sample = {"id": row["id"], "at": row["at"], "values": loads(row["payload"])}
            if "quality" in columns and row["quality"]:
                sample["quality"] = loads(row["quality"])
            samples.append(sample)
        return samples

    def remove(self, samples: list[dict[str, Any]]) -> None:
        for sample in samples:
            self._db.execute("DELETE FROM outbox WHERE id = ?", (sample["id"],))

    def count(self) -> int:
        return self._db.execute("SELECT count(*) FROM outbox").fetchone()[0]


def add_quality_column(db: sqlite3.Connection, table: str) -> None:
    """Databases made before readings had a quality mark lack the column."""
    if not any(column["name"] == "quality" for column in db.execute(f"PRAGMA table_info({table})")):
        db.execute(f"ALTER TABLE {table} ADD COLUMN quality TEXT")
